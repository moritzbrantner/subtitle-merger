import { readWaveform } from '../../../site/lib/browser-transcription'
import type { EmbeddedTrack, VideoInspection } from '../../../site/lib/types'
import { inspectVideo } from '../../../site/lib/wasm'
import type { MediaPlatform } from '../platform'
import type { SubtitleAsset } from '../subtitle-session'
import type { LoadWarning } from '../video-load'

const files = new Map<string, File>()

export function mediaFile(id: string | undefined): File {
  const file = id === undefined ? undefined : files.get(id)
  if (!file) {
    throw new Error('The media file is no longer open. Choose it again.')
  }
  return file
}

export const requestVideoLoad: MediaPlatform['requestVideoLoad'] = async (source) => {
  if (typeof source === 'string') {
    throw new Error('The browser version opens files, not paths.')
  }
  const id = crypto.randomUUID()
  files.set(id, source)
  return {
    loadId: id,
    video: {
      id,
      filename: source.name,
      stem: source.name.replace(/\.[^.]+$/, ''),
      mediaUrl: URL.createObjectURL(source),
      mimeType: source.type,
    },
    subtitles: [],
    warnings: [],
  }
}

export const releaseMedia: MediaPlatform['releaseMedia'] = (media) => {
  files.delete(media.id)
  URL.revokeObjectURL(media.mediaUrl)
}

export function embeddedSubtitleAsset(track: EmbeddedTrack, durationMs: number): SubtitleAsset {
  const cues = track.cues.map(({ startMs, endMs, text }) => ({ startMs, endMs, text }))
  return {
    id: `embedded-${crypto.randomUUID()}`,
    label: [track.title, track.language !== 'und' && track.language.toUpperCase()]
      .filter(Boolean)
      .join(' — '),
    kind: 'text',
    mediaType: 'text',
    color: '#2fbf71',
    durationMs: Math.max(durationMs, ...cues.map((cue) => cue.endMs)),
    data: { mediaType: 'text', format: 'webvtt', language: track.language, cues },
  }
}

export const loadSubtitleAssets: MediaPlatform['loadSubtitleAssets'] = async (load, durationMs) => {
  const file = mediaFile(load.video.id)
  // Only these containers can carry subtitle tracks the reader understands.
  if (!/\.(mp4|m4v|mov|mkv|webm)$/i.test(file.name)) {
    return { assets: [], warnings: [] }
  }
  const warn = (message: string): LoadWarning => ({ filename: file.name, message })
  let inspection: VideoInspection
  try {
    inspection = await inspectVideo(file)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { assets: [], warnings: [warn(`Embedded subtitles could not be read. ${reason}`)] }
  }
  return {
    assets: inspection.tracks
      .filter((track) => track.cues.length)
      .map((track) => embeddedSubtitleAsset(track, durationMs)),
    warnings: [
      ...inspection.warnings.map(warn),
      ...inspection.unsupported.map((track) =>
        warn(`${track.title || track.language || track.codec}: ${track.reason}`),
      ),
    ],
  }
}

export const loadReferenceVideoAudio: MediaPlatform['loadReferenceVideoAudio'] = async (
  source,
  options = {},
) => {
  const audio = await readWaveform(mediaFile(source.id), {
    durationMs: options.durationMs ?? 0,
    sampleCount: options.sampleCount ?? 512,
    signal: options.signal,
  })
  return { label: source.filename, ...audio }
}
