// Token-free speaker detection with the two models behind pyannote 3.1: segmentation-3.0 finds who
// speaks within ten seconds, and WeSpeaker embeddings connect those voices across the recording.
import * as transformers from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0";

const RATE = 16_000;
const WINDOW_SECONDS = 10;
const STEP_SECONDS = 2;
const LOCAL_SPEAKERS = 3;
// Class order of the segmentation model: silence, single speakers, then two at once.
const POWERSET = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]];
const MINIMUM_VOICE_SECONDS = 0.4;
// Published pyannote 3.1 clustering settings. Its windows start every second instead of every two.
const MERGE_DISTANCE = 0.7045654963945799;
const MINIMUM_CLUSTER = 12 / STEP_SECONDS;

const models = {
  segmentation: {
    id: "onnx-community/pyannote-segmentation-3.0",
    revision: "733a93b6473d019a773298e08cefa686894b1854",
  },
  embedding: {
    id: "onnx-community/wespeaker-voxceleb-resnet34-LM",
    revision: "6a61a1833ff2583aabeba044f5c8221f00b67ceb",
  },
};

async function loadModels(onDownload) {
  const progress_callback = ({ status, file, loaded, total }) => {
    if (status === "progress") {
      onDownload({ file, loaded, total });
    }
  };
  const { segmentation, embedding } = models;
  const load = (loader, { id, revision }, options) =>
    loader.from_pretrained(id, { revision, progress_callback, ...options });
  return Promise.all([
    // The small recurrent segmentation model is faster on the CPU.
    load(transformers.AutoModelForAudioFrameClassification, segmentation, {
      device: "wasm",
      dtype: "fp32",
    }),
    load(transformers.AutoModel, embedding, { device: "webgpu", dtype: "fp32" }),
    load(transformers.AutoProcessor, embedding),
  ]);
}

/** Marks which of the window's voices are active in every frame. */
function activity(logits) {
  const [, frames, classes] = logits.dims;
  const active = Array.from({ length: LOCAL_SPEAKERS }, () => new Uint8Array(frames));
  for (let frame = 0; frame < frames; frame += 1) {
    const row = logits.data.subarray(frame * classes, (frame + 1) * classes);
    for (const speaker of POWERSET[row.indexOf(Math.max(...row))]) {
      active[speaker][frame] = 1;
    }
  }
  return active;
}

/** Joins the parts of a window where only this voice speaks. */
function soloSamples(samples, active, speaker) {
  const frames = active[speaker].length;
  const size = samples.length / frames;
  const parts = [];
  for (let frame = 0; frame < frames; frame += 1) {
    if (active.every((voice, index) => voice[frame] === (index === speaker ? 1 : 0))) {
      parts.push(samples.subarray(Math.floor(frame * size), Math.floor((frame + 1) * size)));
    }
  }
  const joined = new Float32Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

function normalized(vector) {
  const length = Math.hypot(...vector) || 1;
  return Float32Array.from(vector, (value) => value / length);
}

function distance(a, b) {
  let sum = 0;
  for (let index = 0; index < a.length; index += 1) {
    sum += (a[index] - b[index]) ** 2;
  }
  return Math.sqrt(sum);
}

function mean(vectors) {
  const result = new Float32Array(vectors[0].length);
  for (const vector of vectors) {
    for (let index = 0; index < result.length; index += 1) {
      result[index] += vector[index] / vectors.length;
    }
  }
  return result;
}

function nearest(vector, centers) {
  let best = 0;
  for (let index = 1; index < centers.length; index += 1) {
    if (distance(vector, centers[index]) < distance(vector, centers[best])) {
      best = index;
    }
  }
  return best;
}

/** Centroid-linkage clustering. Clusters too small to be a speaker join the closest large one. */
export function clusterVoices(vectors) {
  const clusters = vectors.map((center, index) => ({ center, members: [index] }));
  const closest = (from) => {
    let best = { distance: Infinity };
    for (const cluster of clusters) {
      if (cluster === from) continue;
      const gap = distance(from.center, cluster.center);
      if (gap < best.distance) best = { cluster, distance: gap };
    }
    return best;
  };
  for (const cluster of clusters) cluster.closest = closest(cluster);
  while (clusters.length > 1) {
    const first = clusters.reduce((a, b) => (b.closest.distance < a.closest.distance ? b : a));
    if (first.closest.distance > MERGE_DISTANCE) break;
    const second = first.closest.cluster;
    clusters.splice(clusters.indexOf(second), 1);
    const total = first.members.length + second.members.length;
    first.center = first.center.map(
      (value, index) =>
        (value * first.members.length + second.center[index] * second.members.length) / total,
    );
    first.members.push(...second.members);
    first.closest = closest(first);
    for (const cluster of clusters) {
      if (cluster === first) continue;
      if (cluster.closest.cluster === first || cluster.closest.cluster === second) {
        cluster.closest = closest(cluster);
      } else {
        const gap = distance(cluster.center, first.center);
        if (gap < cluster.closest.distance) cluster.closest = { cluster: first, distance: gap };
      }
    }
  }
  const smallest = Math.min(MINIMUM_CLUSTER, Math.max(1, Math.round(vectors.length / 10)));
  const large = clusters.filter(({ members }) => members.length >= smallest);
  const kept = large.length ? large : [{ members: vectors.map((_, index) => index) }];
  const centers = kept.map(({ members }) => mean(members.map((index) => vectors[index])));
  return vectors.map((vector) => nearest(vector, centers));
}

/** Combines overlapping windows into one timeline of speaker turns. */
function speakerTurns(windows, duration) {
  const frameSeconds = WINDOW_SECONDS / windows[0].active[0].length;
  const length = Math.ceil(duration / frameSeconds);
  const speakers = 1 + Math.max(-1, ...windows.flatMap(({ clusters }) => clusters));
  const votes = Array.from({ length: speakers }, () => new Uint8Array(length));
  const counts = new Uint8Array(length);
  const coverage = new Uint8Array(length);
  for (const { startSeconds, active, clusters } of windows) {
    const offset = Math.round(startSeconds / frameSeconds);
    for (let frame = 0; frame < active[0].length && offset + frame < length; frame += 1) {
      const present = new Set();
      active.forEach((voice, index) => {
        if (!voice[frame]) return;
        counts[offset + frame] += 1;
        if (clusters[index] >= 0) present.add(clusters[index]);
      });
      coverage[offset + frame] += 1;
      for (const speaker of present) votes[speaker][offset + frame] += 1;
    }
  }
  const turns = [];
  const open = new Map();
  for (let frame = 0; frame <= length; frame += 1) {
    const speaking = frame < length ? Math.round(counts[frame] / (coverage[frame] || 1)) : 0;
    const top = votes
      .map((voice, speaker) => ({ speaker, score: frame < length ? voice[frame] : 0 }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, speaking)
      .map(({ speaker }) => speaker);
    for (const [speaker, start] of open) {
      if (top.includes(speaker)) continue;
      turns.push({ speaker, startSeconds: start * frameSeconds, endSeconds: frame * frameSeconds });
      open.delete(speaker);
    }
    for (const speaker of top) {
      if (!open.has(speaker)) open.set(speaker, frame);
    }
  }
  turns.sort((a, b) => a.startSeconds - b.startSeconds);
  // Number the speakers in the order they are first heard.
  const names = new Map();
  return turns.map(({ speaker, ...turn }) => {
    if (!names.has(speaker)) {
      names.set(speaker, `SPEAKER_${String(names.size).padStart(2, "0")}`);
    }
    return { speaker: names.get(speaker), ...turn };
  });
}

export async function detectSpeakers(samples, { onDownload, onProgress }) {
  const [segmentation, embedding, processor] = await loadModels(onDownload);
  const duration = samples.length / RATE;
  const starts = [];
  for (let start = 0; start === 0 || start + WINDOW_SECONDS - STEP_SECONDS < duration; ) {
    starts.push(start);
    start += STEP_SECONDS;
  }
  const windows = [];
  const voices = [];
  for (const [index, startSeconds] of starts.entries()) {
    const audio = new Float32Array(WINDOW_SECONDS * RATE);
    const from = startSeconds * RATE;
    audio.set(samples.subarray(from, from + audio.length));
    const input_values = new transformers.Tensor("float32", audio, [1, 1, audio.length]);
    const { logits } = await segmentation({ input_values });
    const active = activity(logits);
    const window = { startSeconds, active, clusters: active.map(() => -1) };
    windows.push(window);
    for (let speaker = 0; speaker < LOCAL_SPEAKERS; speaker += 1) {
      const solo = soloSamples(audio, active, speaker);
      if (solo.length < MINIMUM_VOICE_SECONDS * RATE) continue;
      const output = await embedding(await processor(solo));
      const vector = (output.last_hidden_state ?? output.embeddings ?? output.logits).data;
      voices.push({ window, speaker, vector: normalized(vector) });
    }
    onProgress({ percent: ((index + 1) / starts.length) * 100 });
  }
  if (!voices.length) {
    return { segments: [] };
  }
  const clusters = clusterVoices(voices.map(({ vector }) => vector));
  voices.forEach(({ window, speaker }, index) => {
    window.clusters[speaker] = clusters[index];
  });
  return { segments: speakerTurns(windows, duration) };
}
