import { browserPlatform } from './browser/platform'
import {
  cancelSubtitleJob,
  fetchGenerationPreflight,
  startSubtitleGeneration,
  subscribeSubtitleJob,
  whisperModels,
  type GenerationPreflight,
  type WhisperModel,
} from './generation/client'
import { loadReferenceVideoAudio } from './reference-video-audio'
import { loadSubtitleAssets, releaseMedia, requestVideoLoad, type LoadedVideo } from './video-load'

export type MediaPlatform = {
  requestVideoLoad: typeof requestVideoLoad
  loadSubtitleAssets: typeof loadSubtitleAssets
  loadReferenceVideoAudio: typeof loadReferenceVideoAudio
  releaseMedia: (media: LoadedVideo) => void
}

export type SpeakerModel = {
  id: string
  label: string
  gated: boolean
}

/** Present when the speaker model is gated and must be unlocked in the editor first. */
export type SpeakerAccessPlatform = {
  isUnlocked: () => Promise<boolean>
  unlock: (
    token: string,
    onProgress: (message: string) => void,
    signal: AbortSignal,
  ) => Promise<void>
  lock: () => Promise<void>
}

type GenerationPlatform = {
  models: readonly WhisperModel[]
  defaultModel: WhisperModel
  alignsByDefault: boolean
  /** Largest first download for this language, when it is worth a warning. */
  alignmentDownload?: (language: string) => string
  requiresLanguage: boolean
  canTranslate: (source: string, target: string) => boolean
  /** Offered as a choice when there is more than one. */
  speakerModels?: readonly SpeakerModel[]
  speakerAccess?: SpeakerAccessPlatform
  preflight: (signal?: AbortSignal) => Promise<GenerationPreflight>
  startSubtitleGeneration: typeof startSubtitleGeneration
  subscribeSubtitleJob: typeof subscribeSubtitleJob
  cancelSubtitleJob: typeof cancelSubtitleJob
}

/** Everything the editor needs from its host. The UI above this seam is shared. */
export type EditorPlatform = {
  opensPaths: boolean
  mergeToolUrl?: string
  media: MediaPlatform
  generation: GenerationPlatform
}

const localPlatform: EditorPlatform = {
  opensPaths: true,
  media: { requestVideoLoad, loadSubtitleAssets, loadReferenceVideoAudio, releaseMedia },
  generation: {
    models: whisperModels,
    defaultModel: 'small',
    alignsByDefault: true,
    requiresLanguage: false,
    canTranslate: () => true,
    preflight: (signal) => fetchGenerationPreflight(fetch, signal),
    startSubtitleGeneration,
    subscribeSubtitleJob,
    cancelSubtitleJob,
  },
}

export const platform: EditorPlatform =
  import.meta.env.MODE === 'pages' ? browserPlatform : localPlatform
