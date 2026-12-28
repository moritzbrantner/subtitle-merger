import {
  loadTimelineAudioMetadata,
  type TimelineAudioMetadata,
} from '@moritzbrantner/timeline-editor/audio'

export type ReferenceVideoAudio = {
  label: string
  waveform: number[]
  channels?: number
  sampleRate?: number
}

type ReferenceVideoAudioSource = {
  id?: string
  audioUrl?: string
  filename: string
  mediaUrl: string
  mimeType: string
}

type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
type MetadataLoader = (
  file: File,
  options?: { sampleCount?: number; normalize?: boolean },
) => Promise<TimelineAudioMetadata>

export type LoadReferenceVideoAudioOptions = {
  fetcher?: Fetcher
  metadataLoader?: MetadataLoader
  sampleCount?: number
  durationMs?: number
  signal?: AbortSignal
}

export async function loadReferenceVideoAudio(
  source: ReferenceVideoAudioSource,
  options: LoadReferenceVideoAudioOptions = {},
): Promise<ReferenceVideoAudio> {
  const fetcher = options.fetcher ?? fetch
  const duration = options.durationMs ?? 0
  const windows = source.audioUrl ? Math.max(1, Math.ceil(duration / 120_000)) : 1
  const waveform: number[] = []
  let metadata: TimelineAudioMetadata = {}
  for (let index = 0; index < windows; index++) {
    options.signal?.throwIfAborted()
    const start = Math.round((index * duration) / windows)
    const length = Math.round(((index + 1) * duration) / windows) - start
    const url =
      source.audioUrl && length
        ? source.audioUrl + '?' + new URLSearchParams({ start: String(start), length: String(length) })
        : source.mediaUrl
    const response = await fetcher(url, { signal: options.signal })
    if (!response.ok) {
      throw new Error(`Reference video audio could not be read (${response.status}).`)
    }
    const blob = await response.blob()
    const file = new File([blob], source.filename, {
      type: blob.type || source.mimeType || 'application/octet-stream',
    })
    metadata = await (options.metadataLoader ?? loadTimelineAudioMetadata)(file, {
      sampleCount: Math.max(1, Math.ceil((options.sampleCount ?? 512) / windows)),
      normalize: windows === 1,
    })
    if (!metadata.waveform?.length) {
      throw new Error('Reference video audio could not be decoded.')
    }
    waveform.push(...metadata.waveform)
  }
  return {
    label: source.filename,
    waveform,
    channels: metadata.channels,
    sampleRate: metadata.sampleRate,
  }
}
