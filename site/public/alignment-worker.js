// Times every line by its spoken words: a wav2vec2 model on WebGPU, then the CTC alignment
// shared with Native WhisperX. transformers.js keeps the downloaded models in Cache Storage.
import * as transformers from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0";
import initialize, { alignCtcEmissions } from "./vendor/pkg/audio_analysis_transcription_wasm.js";

const xlsr = (language, revision) => ({
  id: `XDcobra/wav2vec2-large-xlsr-53-${language}-ONNX`,
  revision,
});
// Each model must emit characters and offer both fp32 and fp16 weights.
const models = {
  en: { id: "Xenova/wav2vec2-base-960h", revision: "a19f851b3d42865797e410752b4c570c871e4825" },
  de: xlsr("german", "1de8b499976baa5439b5c106cbd163d649dbe3fa"),
  fr: xlsr("french", "3c0b587393628693a0188aef25d29d6212dc8130"),
  es: xlsr("spanish", "ce8c6ded2261a6dd5b902cbbcd46d330f7e92c37"),
  it: xlsr("italian", "6649e00b79ac5408bd28acf8660a3a903c77be07"),
  nl: xlsr("dutch", "dc3fb1321d2686e3e24d572bac181ea0346c5285"),
  pl: xlsr("polish", "c420ac06eb77821c07b20687108f2508ceea7d52"),
  pt: {
    id: "onnx-community/wav2vec2-large-xlsr-53-portuguese-ONNX",
    revision: "6f425223d83cd1ad134c007798c47f2e122744fd",
  },
};

const RATE = 16_000;
// Whisper works through the recording in windows of this length.
const STRETCH_SECONDS = 30;
const MARGIN_SECONDS = 1;

function report(stage, message, detail) {
  self.postMessage({ type: "progress", progress: { stage, message, detail } });
}

async function vocabularyOf({ id, revision }, config) {
  const url = `https://huggingface.co/${id}/resolve/${revision}/vocab.json`;
  const response = await fetch(url, { credentials: "omit" });
  if (!response.ok) {
    throw new Error(`The alignment model could not be downloaded (HTTP ${response.status}).`);
  }
  const tokens = Array(config.vocab_size).fill("");
  for (const [token, index] of Object.entries(await response.json())) {
    tokens[index] = token;
  }
  return { blankId: config.pad_token_id, tokens };
}

async function loadModel(language) {
  const model = models[language];
  if (!model) {
    throw new Error("Word alignment is not available for this language.");
  }
  const adapter = await navigator.gpu?.requestAdapter();
  const network = await transformers.AutoModelForCTC.from_pretrained(model.id, {
    revision: model.revision,
    device: "webgpu",
    dtype: adapter?.features.has("shader-f16") ? "fp16" : "fp32",
    progress_callback: ({ status, file, loaded, total }) => {
      if (status === "progress") {
        report("model", "Downloading the alignment model…", { file, loaded, total });
      }
    },
  });
  return { network, vocabulary: await vocabularyOf(model, network.config) };
}

function normalize(samples) {
  let sum = 0;
  for (const sample of samples) sum += sample;
  const mean = sum / samples.length;
  let squares = 0;
  for (const sample of samples) squares += (sample - mean) ** 2;
  const scale = 1 / Math.sqrt(squares / samples.length + 1e-7);
  return samples.map((sample) => (sample - mean) * scale);
}

/** Log probabilities of every character for every frame. */
async function emissionsOf(network, samples) {
  const input_values = new transformers.Tensor("float32", normalize(samples), [1, samples.length]);
  const { logits } = await network({ input_values });
  const [, frames, width] = logits.dims;
  const { data } = logits.to("float32");
  return Array.from({ length: frames }, (_, frame) => {
    const row = data.subarray(frame * width, (frame + 1) * width);
    const peak = Math.max(...row);
    let total = 0;
    for (const value of row) total += Math.exp(value - peak);
    const norm = peak + Math.log(total);
    return Array.from(row, (value) => Math.min(0, value - norm));
  });
}

/** The aligner matches unknown characters to any sound, so silent punctuation would drift. */
const spokenText = (text) =>
  text
    .normalize("NFC")
    .replace(/[’`´]/g, "'")
    .replace(/[^\p{L}\p{M}\p{N}'\s]+/gu, " ")
    .replace(/(?<![\p{L}\p{N}])'+|'+(?![\p{L}\p{N}])/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Silent letters, as in the French "tous", can be placed after the speech has ended. */
function trimSilentEnd(samples, startSeconds, endSeconds) {
  const size = RATE / 50;
  const levels = [];
  for (let at = Math.floor(startSeconds * RATE); at < endSeconds * RATE; at += size) {
    const frame = samples.subarray(at, at + size);
    levels.push(Math.sqrt(frame.reduce((sum, value) => sum + value * value, 0) / size));
  }
  const audible = Math.max(...levels) / 25;
  const last = levels.findLastIndex((level) => level > audible);
  return Math.min(endSeconds, startSeconds + ((last + 1) * size) / RATE);
}

/** Splits the lines into stretches short enough for one model run. */
function stretchesOf(segments) {
  const stretches = [];
  for (const [index, { startSeconds, endSeconds, text }] of segments.entries()) {
    const line = { index, startSeconds, endSeconds, words: spokenText(text).split(" ").filter(Boolean) };
    const current = stretches.at(-1);
    if (current && endSeconds - current[0].startSeconds <= STRETCH_SECONDS) {
      current.push(line);
    } else {
      stretches.push([line]);
    }
  }
  return stretches;
}

/**
 * Returns times and a confidence per line, or null without words. Speech models can misplace lines
 * by seconds, for example after silence. Matching all words of a stretch in order corrects that.
 */
async function align({ samples, segments, language }) {
  await initialize();
  const { network, vocabulary } = await loadModel(language);
  const duration = samples.length / RATE;
  const lines = segments.map(() => null);
  const stretches = stretchesOf(segments);
  let previousEnd = 0;
  for (const [position, stretch] of stretches.entries()) {
    const startSeconds = Math.max(0, stretch[0].startSeconds - MARGIN_SECONDS, previousEnd);
    // The lines may really be spoken later, up to where the next stretch begins.
    const nextStart = (stretches[position + 1]?.[0].startSeconds ?? duration) + MARGIN_SECONDS;
    const endSeconds = Math.min(duration, nextStart, startSeconds + STRETCH_SECONDS * 1.2);
    const spoken = stretch.filter(({ words }) => words.length);
    if (spoken.length && endSeconds - startSeconds > 0.1) {
      const range = samples.slice(Math.floor(startSeconds * RATE), Math.ceil(endSeconds * RATE));
      const text = spoken.flatMap(({ words }) => words).join(" ");
      const emissions = await emissionsOf(network, range);
      let found = [];
      try {
        const request = { vocabulary, emissions, text, segmentIndex: position };
        found = alignCtcEmissions({ ...request, startSeconds, endSeconds });
      } catch {
        // More text than fits the sound. These lines keep their times.
      }
      let offset = 0;
      for (const { index, words } of found.length ? spoken : []) {
        const heard = found.slice(offset, (offset += words.length));
        const { startSeconds: start } = heard[0];
        const end = trimSilentEnd(samples, start, heard.at(-1).endSeconds);
        const confidence = heard.reduce((sum, word) => sum + (word.confidence ?? 0), 0);
        lines[index] = {
          startSeconds: start,
          endSeconds: end,
          confidence: confidence / heard.length,
        };
        previousEnd = end;
      }
    }
    report("align", "Aligning words…", { percent: ((position + 1) / stretches.length) * 100 });
  }
  return lines;
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ type: "result", result: await align(data) });
  } catch (error) {
    self.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "Words could not be aligned.",
    });
  }
};
