// Unlocks and runs pyannote community-1 in this browser. The access token is used for the two gated
// downloads and then dropped. Only the verified model files are kept, in this browser's own storage.
import { loadGpuInference } from "./pyannote-inference.js";
import { assignBrowserSpeakersToSegments } from "./vendor/audio-analysis-speakers.js";
import { createBrowserCommunityDiarizationAdapter } from "./vendor/pyannote-community.js";
import { loadCommunityDiarizationResources } from "./vendor/pyannote-resources.js";

function report(message, detail) {
  self.postMessage({ type: "progress", progress: { stage: "diarize", message, detail } });
}

const entry = (cacheKey, name) => `${cacheKey}${encodeURIComponent(name)}`;

async function unlock({ token, cacheName, cacheKey }) {
  const { files, ...identity } = await loadCommunityDiarizationResources({
    token,
    onProgress: ({ message }) => report(message),
  });
  await caches.delete(cacheName);
  const cache = await caches.open(cacheName);
  for (const [name, bytes] of Object.entries(files)) {
    await cache.put(entry(cacheKey, name), new Response(bytes));
  }
  // Written last: its presence means that every file is stored.
  const index = { ...identity, names: Object.keys(files) };
  await cache.put(entry(cacheKey, "index.json"), new Response(JSON.stringify(index)));
  return true;
}

async function storedBundle({ cacheName, cacheKey }) {
  const cache = await caches.open(cacheName);
  const read = async (name) => {
    const response = await cache.match(entry(cacheKey, name));
    if (!response) {
      throw new Error("The speaker model is not stored in this browser. Unlock it again.");
    }
    return response;
  };
  const { names, ...identity } = await (await read("index.json")).json();
  const files = {};
  for (const name of names) {
    files[name] = new Uint8Array(await (await read(name)).arrayBuffer());
  }
  return { ...identity, files };
}

async function diarize(message) {
  const adapter = createBrowserCommunityDiarizationAdapter({ loadInference: loadGpuInference });
  try {
    const result = await adapter.diarize(message.samples, await storedBundle(message), {
      onProgress: ({ message: text, completedWindows, totalWindows }) =>
        report(text, { percent: (completedWindows / totalWindows) * 100 }),
    });
    return assignBrowserSpeakersToSegments(message.segments, result).map(({ speaker }) => speaker);
  } finally {
    await adapter.dispose();
  }
}

self.onmessage = async ({ data }) => {
  try {
    const result = data.type === "unlock" ? await unlock(data) : await diarize(data);
    self.postMessage({ type: "result", result });
  } catch (error) {
    self.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "Speakers could not be identified.",
    });
  }
};
