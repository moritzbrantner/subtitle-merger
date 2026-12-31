import type { TimelineTextItemData, TimelineTextCue } from '@moritzbrantner/timeline-editor/text'

import type { CueEffects, EffectCue } from '../../site/shared/cue-effects'
import {
  assStyle,
  assDialogueText,
  defaultStyle,
  type Overrides,
} from '../../site/shared/subtitle-style'
import type { SubtitleDocument } from './subtitle-session'
import { cueOverrides } from './subtitle-style'

export type SubtitleExportFormat = 'srt' | 'webvtt' | 'ass'

export type SubtitleExport = {
  filename: string
  mimeType: string
  text: string
}

type SubtitleTimelineItem = SubtitleDocument['tracks'][number]['items'][number]
type EditableSubtitleItem = SubtitleTimelineItem & {
  data: TimelineTextItemData & { cues: TimelineTextCue[] }
}

type ExportCue = {
  startMs: number
  endMs: number
  text: string
  actor?: string
  effects?: CueEffects
  overrides: Overrides
  x?: number
  y?: number
  layer?: number
  sourceOrder: number
}

type EditableSubtitleTrack = {
  id: string
  label: string
  language?: string
  cues: ExportCue[]
}

function isEditableSubtitleItem(candidate: SubtitleTimelineItem): candidate is EditableSubtitleItem {
  return candidate.data?.mediaType === 'text' && Array.isArray(candidate.data.cues)
}

function subtitleData(document: SubtitleDocument, trackId: string): EditableSubtitleTrack {
  const track = document.tracks.find((candidate) => candidate.id === trackId)

  if (!track) {
    throw new Error(`Subtitle track ${trackId} does not exist.`)
  }

  const items = track.items.filter(isEditableSubtitleItem)

  if (items.length === 0) {
    throw new Error(`Subtitle track ${trackId} has no editable cues.`)
  }

  const cues = items.flatMap((item, itemIndex) => {
    const placementMs = item.startMs ?? 0

    return item.data.cues.map((cue, cueIndex) => ({
      startMs: placementMs + cue.startMs,
      endMs: placementMs + cue.endMs,
      text: cue.overrideText ?? cue.text,
      actor: cue.actor?.trim() || undefined,
      effects: (cue as EffectCue).effects,
      overrides: cueOverrides(item.data, cue),
      x: cue.positionX,
      y: cue.positionY,
      layer: cue.layer,
      sourceOrder: itemIndex * 1_000_000 + cueIndex,
    }))
  })
  const exportLabel = track.data?.exportLabel

  return {
    id: track.id,
    label: typeof exportLabel === 'string' && exportLabel.trim() ? exportLabel : track.label,
    language: items.find((item) => item.data.language)?.data.language,
    cues,
  }
}

function timestamp(milliseconds: number, separator: ',' | '.'): string {
  const value = Math.max(0, Math.round(milliseconds))
  const hours = Math.floor(value / 3_600_000)
  const minutes = Math.floor((value % 3_600_000) / 60_000)
  const seconds = Math.floor((value % 60_000) / 1_000)
  const millis = value % 1_000

  return (
    [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':') +
    `${separator}${String(millis).padStart(3, '0')}`
  )
}

function normalizedCues(cues: ExportCue[]) {
  return cues
    .map((cue) => ({
      ...cue,
      startMs: Math.max(0, cue.startMs),
      endMs: Math.max(cue.startMs, cue.endMs),
      text: cue.text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').trim(),
    }))
    .filter((cue) => cue.text.length > 0)
    .sort((left, right) =>
      left.startMs === right.startMs
        ? left.sourceOrder - right.sourceOrder
        : left.startMs - right.startMs,
    )
}

function srtCueText(cue: ExportCue, speakerNames: boolean): string {
  return speakerNames && cue.actor ? `${cue.actor}: ${cue.text}` : cue.text
}

function webVttVoice(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function webVttCueText(cue: ExportCue): string {
  return cue.actor ? `<v ${webVttVoice(cue.actor)}>${cue.text}` : cue.text
}

function serializeSrt(cues: ExportCue[], speakerNames: boolean): string {
  return (
    normalizedCues(cues)
      .map(
        (cue, index) =>
          `${index + 1}\n${timestamp(cue.startMs, ',')} --> ${timestamp(cue.endMs, ',')}\n${srtCueText(cue, speakerNames)}`,
      )
      .join('\n\n') + '\n'
  )
}

function serializeWebVtt(cues: ExportCue[]): string {
  const body = normalizedCues(cues)
    .map(
      (cue) => `${timestamp(cue.startMs, '.')} --> ${timestamp(cue.endMs, '.')}\n${webVttCueText(cue)}`,
    )
    .join('\n\n')

  return `WEBVTT\n\n${body}${body ? '\n' : ''}`
}

function safeFilenamePart(value: string): string {
  const normalized = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  return normalized || 'subtitles'
}

export function listEditableSubtitleTracks(
  document: SubtitleDocument,
): Array<{ id: string; label: string; language?: string; hasSpeakers: boolean }> {
  return document.tracks.flatMap((track) => {
    const items = track.items.filter(isEditableSubtitleItem)

    if (!items.some((item) => item.data.cues.some((cue) => (cue.overrideText ?? cue.text).trim()))) {
      return []
    }

    return [
      {
        id: track.id,
        label: track.label,
        language: items.find((item) => item.data.language)?.data.language,
        hasSpeakers: items.some((item) => item.data.cues.some((cue) => cue.actor?.trim())),
      },
    ]
  })
}

/** Media players load subtitles named after the video, with the language before the extension. */
export function subtitleFileStem(mediaStem: string, language?: string) {
  const known = language && language !== 'und'
  return known ? `${mediaStem}.${safeFilenamePart(language)}` : mediaStem
}

export function exportSubtitleTrack(
  document: SubtitleDocument,
  trackId: string,
  format: SubtitleExportFormat,
  fileStem?: string,
  /** SRT can only store a name as part of the visible text. The other formats keep names apart. */
  srtSpeakerNames = false,
): SubtitleExport {
  const track = subtitleData(document, trackId)
  const languageSuffix = track.language ? `-${safeFilenamePart(track.language)}` : ''
  const label = safeFilenamePart(track.label)
  const stem = fileStem || (label.endsWith(languageSuffix) ? label : label + languageSuffix)

  switch (format) {
    case 'ass':
      return {
        filename: stem + '.ass',
        mimeType: 'text/x-ssa;charset=utf-8',
        text: serializeAss(track.cues, document.masterStyle),
      }
    case 'srt':
      return {
        filename: `${stem}.srt`,
        mimeType: 'application/x-subrip;charset=utf-8',
        text: serializeSrt(track.cues, srtSpeakerNames),
      }
    case 'webvtt':
      return {
        filename: `${stem}.vtt`,
        mimeType: 'text/vtt;charset=utf-8',
        text: serializeWebVtt(track.cues),
      }
  }
}

function serializeAss(cues: ExportCue[], master = defaultStyle) {
  function time(ms: number) {
    return timestamp(ms, '.')
      .slice(0, -1)
      .replace(/^0(?=\d:)/, '')
  }
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    'PlayResX: 1920',
    'PlayResY: 1080',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    assStyle('Default', master, 40),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ]
  for (const cue of normalizedCues(cues)) {
    const start = Math.floor(cue.startMs / 10) * 10
    const end = Math.max(start + 10, Math.ceil(cue.endMs / 10) * 10)
    lines.push(
      [
        'Dialogue: ' + (cue.layer ?? 0),
        time(start),
        time(end),
        'Default',
        cue.actor?.replace(/[,\r\n]/g, ' ') ?? '',
        0,
        0,
        0,
        '',
        assDialogueText(
          cue.text,
          cue.overrides,
          cue.x,
          cue.y,
          cue.effects,
          cue.endMs - cue.startMs,
          master,
        ),
      ].join(','),
    )
  }
  return lines.join('\n') + '\n'
}
