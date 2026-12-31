import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getPreferredLocale, type AppMessages } from '../localization'
import type { SubtitleAsset } from '../subtitle-session'
import type { LoadedVideo } from '../video-load'
import { platform } from '../platform'
import {
  isTerminalJob,
  type cancelSubtitleJob,
  type startSubtitleGeneration,
  type subscribeSubtitleJob,
  type GenerationSettings,
  type StartSubtitleGenerationOptions,
  type SubtitleJobSubscription,
} from './client'
import { advanceProgress, planProgress, type GenerationProgress } from './progress'
import type { GeneratedTrack, SubtitleJob, SubtitleJobProgress, SubtitleJobUpdate } from './types'

type SubtitleGenerationDependencies = {
  startSubtitleGeneration: typeof startSubtitleGeneration
  subscribeSubtitleJob: typeof subscribeSubtitleJob
  cancelSubtitleJob?: typeof cancelSubtitleJob
}

type SubtitleGenerationCallbacks = {
  onGeneratingChange: (isGenerating: boolean) => void
  onMessage: (message: string) => void
  onProgress?: (progress: Pick<SubtitleJobProgress, 'phase' | 'percent'>) => void
  onCompleted: (job: SubtitleJob) => void
}

const defaultDependencies: SubtitleGenerationDependencies = platform.generation

function phaseMessage(
  messages: AppMessages,
  { phase, percent }: Pick<SubtitleJobProgress, 'phase' | 'percent'>,
) {
  return `${messages.jobPhases[phase]}…${percent === undefined ? '' : ` ${Math.floor(percent)}%`}`
}

export function createSubtitleGenerationController(
  dependencies: SubtitleGenerationDependencies = defaultDependencies,
) {
  let currentAttempt = 0
  let subscription: SubtitleJobSubscription | null = null
  let startup: AbortController | null = null
  let activeJob: SubtitleJob | null = null
  let activeCallbacks: SubtitleGenerationCallbacks | null = null

  const closeSubscription = () => {
    subscription?.close()
    subscription = null
  }
  const cancelServerJob = (job: SubtitleJob) => {
    if (!isTerminalJob(job)) {
      void dependencies.cancelSubtitleJob?.(job.jobId).catch(() => undefined)
    }
  }
  const cancel = () => {
    currentAttempt += 1
    startup?.abort()
    startup = null
    closeSubscription()
    if (activeJob) { cancelServerJob(activeJob) }
    activeJob = null
    activeCallbacks?.onGeneratingChange(false)
    activeCallbacks = null
  }

  const generate = async (
    options: StartSubtitleGenerationOptions,
    messages: AppMessages,
    callbacks: SubtitleGenerationCallbacks,
  ) => {
    cancel()
    const attempt = currentAttempt
    const isCurrentAttempt = () => currentAttempt === attempt
    const abort = new AbortController()
    startup = abort
    activeCallbacks = callbacks
    let finished = false

    callbacks.onGeneratingChange(true)
    callbacks.onMessage(messages.preparingGeneration)

    const applyJob = (job: SubtitleJob) => {
      if (!isCurrentAttempt() || finished) { return }
      activeJob = job
      callbacks.onMessage(
        isTerminalJob(job) && job.message
          ? job.message
          : phaseMessage(messages, job),
      )
      if (!isTerminalJob(job)) { callbacks.onProgress?.(job) }
      if (isTerminalJob(job)) {
        finished = true
        activeJob = null
        activeCallbacks = null
        closeSubscription()
        callbacks.onGeneratingChange(false)
        if (job.sourceTrack || job.translationTrack) { callbacks.onCompleted(job) }
      }
    }
    const applyUpdate = (update: SubtitleJobUpdate) => {
      if (!isCurrentAttempt() || finished) { return }
      if (update.kind === 'progress') {
        callbacks.onProgress?.(update.progress)
        callbacks.onMessage(phaseMessage(messages, update.progress))
      } else {
        applyJob(update.job)
      }
    }

    try {
      const job = await dependencies.startSubtitleGeneration({ ...options, signal: abort.signal })
      if (!isCurrentAttempt()) {
        cancelServerJob(job)
        return
      }
      startup = null
      applyJob(job)
      if (finished) { return }

      const nextSubscription = dependencies.subscribeSubtitleJob(job.jobId, applyUpdate, {
        onProtocolError: () => {
          if (isCurrentAttempt() && !finished) { callbacks.onMessage(messages.generationRunning) }
        },
        onFatalError: (message) => {
          if (!isCurrentAttempt() || finished) { return }
          finished = true
          activeJob = null
          activeCallbacks = null
          closeSubscription()
          callbacks.onGeneratingChange(false)
          callbacks.onMessage(message)
        },
      })
      // A source may synchronously replay a terminal snapshot while subscribing.
      if (!isCurrentAttempt() || finished) { nextSubscription.close() }
      else { subscription = nextSubscription }
    } catch (error) {
      if (isCurrentAttempt()) {
        startup = null
        if (activeJob) { cancelServerJob(activeJob) }
        activeJob = null
        activeCallbacks = null
        finished = true
        closeSubscription()
        callbacks.onGeneratingChange(false)
        callbacks.onMessage(error instanceof Error ? error.message : messages.jobPhases.failed)
      }
    }
    // Busy remains true throughout model setup and inference, not merely the POST.
  }

  return { generate, cancel, dispose: cancel }
}

export function buildGeneratedSubtitleAssets(
  job: SubtitleJob,
  referenceVideoDurationMs: number,
  messages: AppMessages,
  idFactory: () => string = () => crypto.randomUUID(),
): SubtitleAsset[] {
  const tracks = [
    job.sourceTrack
      ? { track: job.sourceTrack, label: messages.sourceTrack, color: '#167c78' }
      : undefined,
    ...[job.translationTrack, ...(job.additionalTranslationTracks ?? [])].map((track, i) =>
      track ? { track, label: messages.translationTrack, color: ['#8055bb', '#3c73bd', '#b36734'][i % 3] } : undefined,
    ),
  ].filter(
    (entry): entry is { track: GeneratedTrack; label: string; color: string } => Boolean(entry),
  )

  return tracks.map(({ track, label, color }) => ({
    id: `${label.toLowerCase()}-${idFactory()}`,
    label: `${label} — ${track.language.toUpperCase()}`,
    kind: 'text',
    mediaType: 'text',
    color,
    durationMs: Math.max(referenceVideoDurationMs, ...track.cues.map((cue) => cue.endMs)),
    data: {
      mediaType: 'text' as const,
      format: 'webvtt' as const,
      language: track.language,
      cues: track.cues,
    },
  }))
}

type UseSubtitleGenerationOptions = {
  messages: AppMessages
  video?: LoadedVideo
  referenceVideoDurationMs?: number
  onCompletedAssets: (assets: SubtitleAsset[]) => void
}

type GenerationStatus = {
  videoId?: string
  isGenerating: boolean
  message?: string
  progress?: GenerationProgress
}

export function useSubtitleGeneration({
  messages, video, referenceVideoDurationMs, onCompletedAssets,
}: UseSubtitleGenerationOptions) {
  const controller = useMemo(() => createSubtitleGenerationController(), [])
  const previousVideoIdRef = useRef(video?.id)
  const [settings, setSettings] = useState<GenerationSettings>(() => ({
    sourceLanguage: getPreferredLocale(),
    targetLanguages: [],
    model: platform.generation.defaultModel,
    alignment: platform.generation.alignsByDefault,
    diarize: false,
    speakerModel: platform.generation.speakerModels?.[0]?.id,
  }))
  const [status, setStatus] = useState<GenerationStatus>({ videoId: video?.id, isGenerating: false })

  useEffect(() => () => controller.dispose(), [controller])
  useEffect(() => {
    if (previousVideoIdRef.current === video?.id) { return }
    previousVideoIdRef.current = video?.id
    controller.cancel()
    setStatus({ videoId: video?.id, isGenerating: false })
  }, [controller, video?.id])

  const generate = useCallback(async () => {
    if (!video || referenceVideoDurationMs === undefined) { return }
    const videoId = video.id
    setStatus({ videoId, isGenerating: true, progress: planProgress(settings) })
    await controller.generate(
      { video, ...settings, durationMs: referenceVideoDurationMs },
      messages,
      {
        onGeneratingChange: (isGenerating) => {
          setStatus((current) => ({ ...current, videoId, isGenerating }))
        },
        onProgress: (report) => {
          const now = Date.now()
          setStatus((current) =>
            current.progress
              ? { ...current, progress: advanceProgress(current.progress, report, now) }
              : current,
          )
        },
        onMessage: (message) => {
          setStatus((current) => ({ ...current, videoId, message }))
        },
        onCompleted: (job) => {
          const assets = buildGeneratedSubtitleAssets(job, referenceVideoDurationMs, messages)
          if (assets.some(asset => asset.data?.cues?.length)) { onCompletedAssets(assets) }
          else { setStatus({ videoId, isGenerating: false, message: messages.emptyResult }) }
        },
      },
    )
  }, [
    controller,
    settings,
    messages,
    onCompletedAssets,
    referenceVideoDurationMs,
    video,
  ])

  const isCurrentVideo = status.videoId === video?.id
  return {
    settings, setSettings, generate,
    isGenerating: isCurrentVideo ? status.isGenerating : false,
    generationMessage: isCurrentVideo ? status.message : undefined,
    progress: isCurrentVideo ? status.progress : undefined,
    cancel: () => {
      controller.cancel()
      setStatus({ videoId: video?.id, isGenerating: false, message: messages.jobPhases.cancelled })
    },
  }
}
