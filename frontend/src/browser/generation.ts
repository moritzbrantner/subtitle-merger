import { generatedSubtitleTrack } from '../../../site/lib/browser-generation'
import {
  inspectBrowserTranscriptionSupport,
  readSpeechSamples,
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
  SubtitleJobPhase,
  SubtitleJobProgress,
  SubtitleJobUpdate,
} from '../generation/types'
import { alignWords, applyAlignment, doubtfulLines } from './alignment'
import { mediaFile } from './media'
import { identifySpeakers, isUnlocked, speakerModels } from './speakers'
import { prepareTranslation } from './translation'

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
    cacheDir: 'browser storage',
    modelDownloadsAutomatic: true,
    diarizationAvailable: true,
  }
}

const workPhases: Record<string, SubtitleJobPhase> = {
  transcribe: 'transcribing',
  align: 'aligning',
  diarize: 'diarizing',
  translate: 'translating',
}

/** Turns one worker's per-file and per-step reports into a phase with a percentage. */
export function createProgressReader(durationSeconds = 0) {
  const downloads = new Map<string, { loaded: number; total: number }>()
  let working = false
  return ({ stage = '', detail }: BrowserTranscriptionProgress): SubtitleJobProgress | undefined => {
    const info = (detail ?? {}) as Record<string, unknown>
    const phase = workPhases[stage]
    if (phase) {
      working = true
      let percent = typeof info.percent === 'number' ? info.percent : undefined
      // Whisper reports where each window starts, so everything before it is done.
      if (typeof info.windowStartSeconds === 'number' && durationSeconds > 0) {
        percent = Math.min(100, (info.windowStartSeconds / durationSeconds) * 100)
      }
      return { state: 'running', phase, percent }
    }
    // Runtimes report decoding and an already loaded model again for every window or batch.
    if (working) return undefined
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

export const startSubtitleGeneration: typeof StartJob = async (options) => {
  const { sourceLanguage: language = '', targetLanguages = [], model = 'base' } = options
  const { alignment, diarize, speakerModel = speakerModels[0].id } = options
  const file = mediaFile(options.video.id)
  if (!language) {
    throw new Error('Choose the spoken language first.')
  }
  const abort = new AbortController()
  const { signal } = abort
  // Prepared before the first await, while the click still allows a language download.
  const translations = targetLanguages.map((target) => ({
    target,
    ...prepareTranslation(language, target, signal),
  }))
  const gated = speakerModels.some(({ id, gated }) => gated && id === speakerModel)
  if (diarize && gated && !(await isUnlocked())) {
    abort.abort()
    throw new Error('Unlock pyannote with your Hugging Face token first, or turn off Identify speakers.')
  }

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
  const reportStage = (overall = (percent: number) => percent) => {
    const read = createProgressReader((options.durationMs ?? 0) / 1000)
    return (progress: BrowserTranscriptionProgress) => {
      const next = read(progress)
      if (!next) return
      const working = next.percent !== undefined && !next.phase.endsWith('Models')
      const percent = working ? overall(next.percent!) : next.percent
      publish({ kind: 'progress', progress: { ...next, percent } })
    }
  }

  const run = async () => {
    const result = await transcribeReferenceVideo(
      file,
      `onnx-community/whisper-${model}`,
      reportStage(),
      signal,
      language,
    )
    let cues: GeneratedCue[] = generatedSubtitleTrack(result, file).cues.map(
      ({ startMs, endMs, text }) => ({ startMs, endMs, text }),
    )
    // Later steps add to the transcript. Their failure must not discard it.
    const notices: string[] = []
    let decoded: Promise<Float32Array> | undefined
    const speech = () => (decoded ??= readSpeechSamples(file, signal))
    if (alignment && cues.length) {
      publish({ kind: 'progress', progress: { state: 'running', phase: 'aligning' } })
      try {
        const times = await alignWords(await speech(), cues, language, reportStage(), signal)
        cues = applyAlignment(cues, times)
        const doubtful = doubtfulLines(times)
        if (doubtful) {
          notices.push(
            `Check these lines, their words barely match the sound: ${doubtful}. Whisper may have misheard or invented them.`,
          )
        }
      } catch (error) {
        signal.throwIfAborted()
        notices.push(`Words could not be aligned. ${errorMessage(error)}`)
      }
    }
    if (diarize) {
      publish({ kind: 'progress', progress: { state: 'running', phase: 'diarizing' } })
      try {
        const samples = await speech()
        cues = await identifySpeakers(samples, cues, speakerModel, reportStage(), signal)
        const silent = cues.filter((cue) => !cue.actor).length
        if (silent) {
          notices.push(
            `No voice was found behind ${silent} of ${cues.length} lines. Check the lines without a speaker: Whisper can invent text during silence.`,
          )
        }
      } catch (error) {
        signal.throwIfAborted()
        notices.push(`Speakers could not be identified. ${errorMessage(error)}`)
      }
    }
    const tracks: GeneratedTrack[] = []
    for (const [position, { target, pivoted, translate }] of translations.entries()) {
      publish({ kind: 'progress', progress: { state: 'running', phase: 'translating' } })
      try {
        const texts = await translate(
          cues.map((cue) => cue.text),
          reportStage((percent) => (position * 100 + percent) / translations.length),
          signal,
        )
        tracks.push({
          language: target,
          pivoted,
          cues: cues.map((cue, index) => ({ ...cue, text: texts[index] })),
        })
      } catch (error) {
        signal.throwIfAborted()
        notices.push(`${target.toUpperCase()} translation failed. ${errorMessage(error)}`)
      }
    }
    return snapshot({
      state: 'completed',
      phase: 'completed',
      progress: 1,
      message: notices.join(' '),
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
    .finally(() => jobs.delete(jobId))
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
