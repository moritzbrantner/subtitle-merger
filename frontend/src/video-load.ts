import {
  parseTimelineText,
  type TimelineTextFormat,
  type TimelineTextItemData,
} from '@moritzbrantner/timeline-editor/text'

import type { SubtitleAsset } from './subtitle-session'

export type LoadWarning = {
  filename: string
  message: string
}

export type LoadedVideo = {
  frameRate?: number
  hasAudio?: boolean
  audioUrl?: string
  id: string
  filename: string
  stem: string
  mediaUrl: string
  mimeType: string
}

type LoadedSubtitle = {
  id: string
  filename: string
  infixTitle: string
  mediaUrl: string
  textUrl: string
  format: string
  mimeType: string
}

export type VideoLoadResponse = {
  loadId: string
  video: LoadedVideo
  subtitles: LoadedSubtitle[]
  warnings: LoadWarning[]
}

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key]

  if (typeof value !== 'string') {
    throw new Error('Backend returned an invalid video load response.')
  }

  return value
}

function parseLoadedVideo(value: unknown): LoadedVideo {
  if (!isRecord(value)) {
    throw new Error('Backend returned an invalid video load response.')
  }

  return {
    id: readString(value, 'id'),
    filename: readString(value, 'filename'),
    stem: readString(value, 'stem'),
    frameRate:
      typeof value.frameRate === 'number' && value.frameRate > 0 && value.frameRate <= 1000
        ? value.frameRate
        : undefined,
    hasAudio: typeof value.hasAudio === 'boolean' ? value.hasAudio : undefined,
    audioUrl: typeof value.audioUrl === 'string' ? value.audioUrl : undefined,
    mediaUrl: readString(value, 'mediaUrl'),
    mimeType: readString(value, 'mimeType'),
  }
}

function parseLoadedSubtitle(value: unknown): LoadedSubtitle {
  if (!isRecord(value)) {
    throw new Error('Backend returned an invalid video load response.')
  }

  return {
    id: readString(value, 'id'),
    filename: readString(value, 'filename'),
    infixTitle: readString(value, 'infixTitle'),
    mediaUrl: readString(value, 'mediaUrl'),
    textUrl: readString(value, 'textUrl'),
    format: readString(value, 'format'),
    mimeType: readString(value, 'mimeType'),
  }
}

function parseLoadWarning(value: unknown): LoadWarning {
  if (!isRecord(value)) {
    throw new Error('Backend returned an invalid video load response.')
  }

  return {
    filename: readString(value, 'filename'),
    message: readString(value, 'message'),
  }
}

function parseVideoLoadResponse(value: unknown): VideoLoadResponse {
  if (!isRecord(value) || !Array.isArray(value.subtitles) || !Array.isArray(value.warnings)) {
    throw new Error('Backend returned an invalid video load response.')
  }

  return {
    loadId: readString(value, 'loadId'),
    video: parseLoadedVideo(value.video),
    subtitles: value.subtitles.map(parseLoadedSubtitle),
    warnings: value.warnings.map(parseLoadWarning),
  }
}

export async function readApiError(response: Response): Promise<string> {
  try {
    const value: unknown = await response.json()

    if (isRecord(value) && typeof value.error === 'string' && value.error.length > 0) {
      return value.error
    }
  } catch {
    return response.statusText || 'Request failed.'
  }

  return response.statusText || 'Request failed.'
}

export async function requestVideoLoad(
  source: string | File,
  fetcher: Fetch = fetch,
  signal?: AbortSignal,
): Promise<VideoLoadResponse> {
  const response =
    typeof source === 'string'
      ? await fetcher('/api/video-loads', {
          method: 'POST',
          signal,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ path: source.trim() }),
        })
      : await fetcher('/api/media-imports?' + new URLSearchParams({ filename: source.name }), {
          method: 'POST',
          signal,
          body: source,
        })

  if (!response.ok) {
    throw new Error(await readApiError(response))
  }

  const value: unknown = await response.json()
  return parseVideoLoadResponse(value)
}

export function releaseMedia(media: LoadedVideo) {
  // Only imported media carries an audio URL; media opened by path is not owned by the editor.
  if (!media.audioUrl) { return }
  void fetch('/api/media/' + encodeURIComponent(media.id), {
    method: 'DELETE', keepalive: true,
  }).catch((error) => console.warn('Media cleanup failed', error))
}

export function toTimelineTextFormat(format: string): TimelineTextFormat | undefined {
  switch (format) {
    case 'ass':
    case 'ssa':
    case 'srt':
    case 'webvtt':
      return format
    default:
      return undefined
  }
}

function lastCueEndMs(data: TimelineTextItemData): number {
  return Math.max(0, ...(data.cues ?? []).map((cue) => cue.endMs))
}

async function loadSubtitleAsset(
  subtitle: LoadedSubtitle,
  videoDurationMs: number,
  fetcher: Fetch,
): Promise<{ asset?: SubtitleAsset; warnings: LoadWarning[] }> {
  let response: Response

  try {
    response = await fetcher(subtitle.textUrl)
  } catch (error) {
    return {
      warnings: [
        {
          filename: subtitle.filename,
          message: error instanceof Error ? error.message : 'subtitle file could not be read',
        },
      ],
    }
  }

  if (!response.ok) {
    return {
      warnings: [{ filename: subtitle.filename, message: await readApiError(response) }],
    }
  }

  return parseSubtitleAsset(subtitle, await response.text(), videoDurationMs)
}

export function importCaptions(file: File, text: string, durationMs: number) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  const result = parseSubtitleAsset(
    {
      id: crypto.randomUUID(),
      filename: file.name,
      infixTitle: file.name.replace(/\.[^.]+$/, ''),
      format: extension === 'vtt' ? 'webvtt' : (extension ?? ''),
      mimeType: file.type,
      mediaUrl: '',
      textUrl: '',
    },
    text,
    durationMs,
  )
  if (!result.asset) {
    throw new Error(result.warnings.map((w) => w.message).join(' '))
  }
  return result.asset
}

const languageNames = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' })

/** Reads "de" from "movie.de.srt" or "movie.de.forced.srt", but nothing from "movie.cut.srt". */
export function filenameLanguage(filename: string) {
  const [, ...parts] = filename.toLowerCase().split('.').slice(0, -1)
  const suffixes = parts.slice(-2).reverse()
  return suffixes.find((part) => /^[a-z]{2,3}(-[a-z]{2,4})?$/.test(part) && languageNames.of(part))
}

function parseSubtitleAsset(
  subtitle: LoadedSubtitle,
  text: string,
  videoDurationMs: number,
): { asset?: SubtitleAsset; warnings: LoadWarning[] } {
  try {
    const parsed = parseTimelineText(text, {
      format: toTimelineTextFormat(subtitle.format),
      sourceLabel: subtitle.filename,
      mimeType: subtitle.mimeType,
    })
    const warnings = (parsed.warnings ?? []).map((message) => ({
      filename: subtitle.filename,
      message,
    }))

    if (parsed.cues.length === 0) {
      return {
        warnings: [...warnings, { filename: subtitle.filename, message: 'subtitle file has no cues' }],
      }
    }

    const data: TimelineTextItemData = {
      mediaType: 'text',
      format: parsed.format,
      language: filenameLanguage(subtitle.filename),
      text,
      cues: parsed.cues,
      styles: parsed.styles,
      source: {
        id: subtitle.id,
        uri: subtitle.mediaUrl,
        label: subtitle.filename,
        mimeType: subtitle.mimeType,
      },
    }

    return {
      asset: {
        id: subtitle.id,
        label: subtitle.infixTitle,
        kind: 'text',
        mediaType: 'text',
        durationMs: Math.max(lastCueEndMs(data), videoDurationMs),
        color: '#2fbf71',
        data,
      },
      warnings,
    }
  } catch (error) {
    return {
      warnings: [
        {
          filename: subtitle.filename,
          message: error instanceof Error ? error.message : 'subtitle file could not be parsed',
        },
      ],
    }
  }
}

export async function loadSubtitleAssets(
  load: VideoLoadResponse,
  videoDurationMs: number,
  fetcher: Fetch = fetch,
): Promise<{ assets: SubtitleAsset[]; warnings: LoadWarning[] }> {
  const results = await Promise.all(
    load.subtitles.map((subtitle) => loadSubtitleAsset(subtitle, videoDurationMs, fetcher)),
  )

  return {
    assets: results.flatMap((result) => (result.asset ? [result.asset] : [])),
    warnings: [...load.warnings, ...results.flatMap((result) => result.warnings)],
  }
}
