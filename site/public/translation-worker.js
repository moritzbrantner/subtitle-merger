// Translates cue texts with the pinned Helsinki-NLP OPUS-MT models. Pairs without a direct model
// pass through English, one leg after the other.
import { translateBrowserSegments } from "./vendor/browser-translation.js";

const BATCH_SIZE = 8;

// OPUS-MT is trained on single sentences and tends to drop text when given several at once.
function sentences(texts, language) {
  const segmenter = new Intl.Segmenter(language, { granularity: "sentence" });
  return texts.flatMap((text, cue) =>
    Array.from(segmenter.segment(text), ({ segment }) => ({ cue, text: segment.trim() })).filter(
      (part) => part.text,
    ),
  );
}

async function translateLeg(texts, [sourceLanguage, targetLanguage], onPercent) {
  const parts = sentences(texts, sourceLanguage);
  const translated = texts.map(() => []);
  for (let start = 0; start < parts.length; start += BATCH_SIZE) {
    const batch = parts.slice(start, start + BATCH_SIZE);
    const { segments } = await translateBrowserSegments(
      batch.map(({ text }, id) => ({ id, text })),
      {
        sourceLanguage,
        targetLanguage,
        onProgress: (progress) => {
          if (progress.stage === "model") {
            self.postMessage({ type: "progress", progress });
          }
        },
      },
    );
    segments.forEach(({ text }, index) => translated[batch[index].cue].push(text));
    onPercent((start + batch.length) / parts.length);
  }
  return translated.map((part) => part.join(" "));
}

self.onmessage = async ({ data: { texts, legs } }) => {
  try {
    let result = texts;
    for (const [index, leg] of legs.entries()) {
      result = await translateLeg(result, leg, (share) =>
        self.postMessage({
          type: "progress",
          progress: {
            stage: "translate",
            detail: { percent: ((index + share) / legs.length) * 100 },
          },
        }),
      );
    }
    self.postMessage({ type: "result", result });
  } catch (error) {
    self.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "The subtitles could not be translated.",
    });
  }
};
