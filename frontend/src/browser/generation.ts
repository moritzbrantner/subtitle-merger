import { generatedSubtitleTrack } from '../../../site/lib/browser-generation'
import {
  inspectBrowserTranscriptionSupport,
  transcribeReferenceVideo,
  type BrowserTranscriptionProgress,
} from '../../../site/lib/browser-transcription'
import type {
  cancelSubtitleJob as CancelJob,
  GenerationPreflight,
  startSubtitleGeneration as StartJob,
  subscribeSubtitleJob as SubscribeJob,
} from '../generation/client'
import type {
  GeneratedCue,
  GeneratedTrack,
  SubtitleJob,
  SubtitleJobProgress,
  SubtitleJobUpdate,
} from '../generation/types'
import { mediaFile } from './media'
import { canTranslate, createTranslator, type Translator } from './translator'

type BrowserJob = {
  abort: AbortController
  latest: SubtitleJobUpdate
  listener?: (update: SubtitleJobUpdate) => void
}

const jobs = new Map<string, BrowserJob>()

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export async function preflight(): Promise<GenerationPreflight> {
  const support = await inspectBrowserTranscriptionSupport()
  return {
    ready: support.available,
    unavailableReason: support.available ? undefined : support.reason,
    translationAvailable: canTranslate(),
    cacheDir: 'browser storage',
    modelDownloadsAutomatic: true,
    diarizationAvailable: false,
  }
}

/** Turns the runtime's per-file and per-window reports into one phase with a percentage. */
export function createProgressReader() {
  const downloads = new Map<string, { loaded: number; total: number }>()
  let transcribing = false
  return ({ stage, detail }: BrowserTranscriptionProgress): SubtitleJobProgress | undefined => {
    const info = (detail ?? {}) as Record<string, unknown>
    if (stage === 'transcribe') {
      transcribing = true
      return { state: 'running', phase: 'transcribing' }
    }
    // The runtime reports decoding and a cached model again for every window.
    if (transcribing) return undefined
    if (stage !== 'model') return { state: 'running', phase: 'decoding' }
    if (typeof info.file === 'string' && Number(info.total) > 0) {
      downloads.set(info.file, { loaded: Number(info.loaded) || 0, total: Number(info.total) })
    }
    if (!downloads.size) return { state: 'running', phase: 'loadingModels' }
    let loaded = 0
    let total = 0
    for (const download of downloads.values()) {
      loaded += download.loaded
      total += download.total
    }
    return loaded < total
      ? { state: 'running', phase: 'downloadingModels', percent: (loaded / total) * 100 }
      : { state: 'running', phase: 'loadingModels' }
  }
}

export async function translateCues(
  cues: readonly GeneratedCue[],
  translator: Translator,
  signal: AbortSignal,
): Promise<GeneratedCue[]> {
  const translated: GeneratedCue[] = []
  for (const cue of cues) {
    signal.throwIfAborted()
    translated.push({ ...cue, text: await translator.translate(cue.text, { signal }) })
  }
  return translated
}

export const startSubtitleGeneration: typeof StartJob = async (options) => {
  const { sourceLanguage: language = '', targetLanguages = [], model = 'base' } = options
  const file = mediaFile(options.video.id)
  if (!language) {
    throw new Error('Choose the spoken language first.')
  }
  const abort = new AbortController()
  const { signal } = abort
  // Created before the first await, while the click still allows a language download.
  const translators = targetLanguages.map((target) => ({
    target,
    ready: createTranslator(language, target, signal).then(
      (translator) => ({ translator }),
      (error: unknown) => ({ error: errorMessage(error) }),
    ),
  }))

  const jobId = crypto.randomUUID()
  const snapshot = (patch: Partial<SubtitleJob>): SubtitleJob => ({
    jobId,
    sessionId: jobId,
    state: 'running',
    phase: 'checkingModels',
    progress: 0,
    message: '',
    sourceTrack: null,
    translationTrack: null,
    ...patch,
  })
  const started = snapshot({})
  const job: BrowserJob = { abort, latest: { kind: 'snapshot', job: started } }
  jobs.set(jobId, job)
  const publish = (update: SubtitleJobUpdate) => {
    job.latest = update
    job.listener?.(update)
  }

  const run = async () => {
    const readProgress = createProgressReader()
    const result = await transcribeReferenceVideo(
      file,
      `onnx-community/whisper-${model}`,
      (progress) => {
        const next = readProgress(progress)
        if (next) publish({ kind: 'progress', progress: next })
      },
      signal,
      language,
    )
    const cues = generatedSubtitleTrack(result, file).cues.map(({ startMs, endMs, text }) => ({
      startMs,
      endMs,
      text,
    }))
    const tracks: GeneratedTrack[] = []
    const failures: string[] = []
    for (const [index, { target, ready }] of translators.entries()) {
      const percent = (index / translators.length) * 100
      publish({ kind: 'progress', progress: { state: 'running', phase: 'translating', percent } })
      const outcome = await ready
      try {
        if ('error' in outcome) throw new Error(outcome.error)
        const translated = await translateCues(cues, outcome.translator, signal)
        tracks.push({ language: target, pivoted: false, cues: translated })
      } catch (error) {
        signal.throwIfAborted()
        failures.push(`${target.toUpperCase()}: ${errorMessage(error)}`)
      }
    }
    return snapshot({
      state: 'completed',
      phase: 'completed',
      progress: 1,
      message: failures.length ? `Some translations failed. ${failures.join(' ')}` : '',
      sourceTrack: { language, pivoted: false, cues },
      translationTrack: tracks[0] ?? null,
      additionalTranslationTracks: tracks.slice(1),
    })
  }

  run()
    .catch((error: unknown) =>
      snapshot({
        state: signal.aborted ? 'cancelled' : 'failed',
        phase: signal.aborted ? 'cancelled' : 'failed',
        message: signal.aborted ? '' : errorMessage(error),
      }),
    )
    .then((finished) => publish({ kind: 'snapshot', job: finished }))
    .finally(() => {
      for (const { ready } of translators) {
        void ready.then((outcome) => {
          if ('translator' in outcome) outcome.translator.destroy()
        })
      }
      jobs.delete(jobId)
    })
  return started
}

export const subscribeSubtitleJob: typeof SubscribeJob = (jobId, onUpdate) => {
  const job = jobs.get(jobId)
  if (job) {
    job.listener = onUpdate
    onUpdate(job.latest)
  }
  return {
    close: () => {
      if (job) job.listener = undefined
    },
  }
}

export const cancelSubtitleJob: typeof CancelJob = async (jobId) => {
  jobs.get(jobId)?.abort.abort()
}
