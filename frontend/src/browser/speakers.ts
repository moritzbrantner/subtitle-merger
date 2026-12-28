import {
  readSpeechSamples,
  runBrowserWorker,
  type BrowserTranscriptionProgress,
} from '../../../site/lib/browser-transcription'
import type { GeneratedCue } from '../generation/types'

const worker = 'diarization-worker.js'
// Change the name when the pinned model changes, so an outdated copy is never used.
const store = {
  cacheName: 'subtitle-editor-pyannote-community-1',
  cacheKey: `${import.meta.env.BASE_URL}pyannote-community-1/`,
}

export async function isUnlocked(): Promise<boolean> {
  if (!('caches' in globalThis)) return false
  const cache = await caches.open(store.cacheName)
  return (await cache.match(`${store.cacheKey}index.json`)) !== undefined
}

/** Downloads the gated model once. The token is not stored; later sessions use the stored model. */
export async function unlock(
  token: string,
  onProgress: (message: string) => void,
  signal: AbortSignal,
): Promise<void> {
  if (!('caches' in globalThis)) {
    throw new Error('This browser cannot store the speaker model.')
  }
  await runBrowserWorker(
    worker,
    { type: 'unlock', token: token.trim(), ...store },
    { signal, onProgress: ({ message }) => message && onProgress(message) },
  )
}

export async function lock(): Promise<void> {
  await caches.delete(store.cacheName)
}

export async function identifySpeakers(
  file: File,
  cues: readonly GeneratedCue[],
  onProgress: (progress: BrowserTranscriptionProgress) => void,
  signal: AbortSignal,
): Promise<GeneratedCue[]> {
  const speakers = await runBrowserWorker<(string | null)[]>(
    worker,
    {
      type: 'diarize',
      samples: await readSpeechSamples(file, signal),
      segments: cues.map((cue) => ({
        startSeconds: cue.startMs / 1000,
        endSeconds: cue.endMs / 1000,
      })),
      ...store,
    },
    { signal, onProgress },
  )
  return cues.map((cue, index) => ({ ...cue, actor: speakers[index] ?? undefined }))
}
