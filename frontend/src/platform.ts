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

type GenerationPlatform = {
  models: readonly WhisperModel[]
  defaultModel: WhisperModel
  alignment: boolean
  requiresLanguage: boolean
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
    alignment: true,
    requiresLanguage: false,
    preflight: (signal) => fetchGenerationPreflight(fetch, signal),
    startSubtitleGeneration,
    subscribeSubtitleJob,
    cancelSubtitleJob,
  },
}

export const platform: EditorPlatform =
  import.meta.env.MODE === 'pages' ? browserPlatform : localPlatform
