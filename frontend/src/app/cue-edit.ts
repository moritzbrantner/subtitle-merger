import type { TimelineEditorCommand } from '@moritzbrantner/timeline-editor'
import type { TimelineTextCue } from '@moritzbrantner/timeline-editor/text'

import { splitPoint, type LineEdit } from '../../../site/shared/cue-tools'
import type { SubtitleAsset, SubtitleDocument, TimelineItemData } from '../subtitle-session'

export type CueItem = SubtitleDocument['tracks'][number]['items'][number]
export type CueCommand = TimelineEditorCommand<Record<string, unknown>, TimelineItemData>

export function parseTime(value: string) {
  const match = /^(?:(\d+):)?([0-5]?\d):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(value.trim())
  if (!match) {
    return
  }
  const time =
    ((Number(match[1] ?? 0) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000 +
    Number((match[4] ?? '').padEnd(3, '0'))
  return Number.isSafeInteger(time) ? time : undefined
}

export function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000)
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60]
  if (seconds >= 3600) {
    parts.unshift(Math.floor(seconds / 3600))
  }
  return (
    parts.map((part) => String(part).padStart(2, '0')).join(':') +
    '.' +
    String(Math.floor(ms) % 1000).padStart(3, '0')
  )
}

export function cueCommand(item: CueItem, index: number, cue?: TimelineTextCue): CueCommand {
  if (item.data?.mediaType !== 'text') {
    throw new Error('Expected subtitle item')
  }
  const cues = [...(item.data.cues ?? [])]
  if (cue) {
    const previous = cues[index]
    cues[index] = cue
    if (previous?.startMs !== cue.startMs) {
      cues.sort((a, b) => a.startMs - b.startMs)
    }
  } else {
    cues.splice(index, 1)
  }
  const durationMs = cues.reduce((end, entry) => Math.max(end, entry.endMs), 1)
  return { type: 'update-item', itemId: item.id, patch: { durationMs, data: { ...item.data, cues } } }
}

export function manualTrack(label: string, durationMs: number, startMs: number): SubtitleAsset {
  return {
    id: crypto.randomUUID(),
    label,
    durationMs,
    kind: 'text',
    mediaType: 'text',
    color: '#8873ed',
    data: {
      mediaType: 'text',
      format: 'srt',
      cues: [{ startMs, endMs: Math.min(durationMs, startMs + 2000), text: '' }],
    },
  }
}

export function stepPosition(ms: number, direction: -1 | 1, duration: number, fps?: number) {
  const step = fps ? 1000 / fps : 10
  // Snap to the next grid point without accumulating fractional-frame rounding.
  const frame = direction === 1 ? Math.floor((ms + 0.5) / step) + 1 : Math.ceil((ms - 0.5) / step) - 1
  return Math.min(duration, Math.max(0, Math.round(frame * step)))
}

export type CueRowRef = { item: CueItem; index: number; cue: TimelineTextCue }
type Track = SubtitleDocument['tracks'][number]

// Duplicated timeline clips can share the original cue objects. Address edits
// by clip and cue index so each copy stays independently editable.
function address(row: CueRowRef) {
  return row.item.id + ':' + row.index
}
function rewriteCues(track: Track, changes: Map<string, TimelineTextCue[]>): Track {
  const items = track.items.map((item) => {
    if (
      item.data?.mediaType !== 'text' ||
      !item.data.cues?.some((_, i) => changes.has(item.id + ':' + i))
    )
      return item
    const cues = item.data.cues
      .flatMap((c, i) => changes.get(item.id + ':' + i) ?? [c])
      .sort((a, b) => a.startMs - b.startMs)
    return {
      ...item,
      durationMs: cues.reduce((end, c) => Math.max(c.endMs, end), 1),
      data: { ...item.data, cues },
    }
  })
  return { ...track, items }
}

export function changeLines(track: Track, rows: CueRowRef[], edits: LineEdit[]) {
  const changes = new Map<string, TimelineTextCue[]>()
  for (const edit of edits) {
    const row = rows[edit.index]
    if (!row || row.item.locked || track.locked) return track
    changes.set(address(row), [
      {
        ...row.cue,
        startMs: edit.startMs - row.item.startMs,
        endMs: edit.endMs - row.item.startMs,
        text: edit.text,
        overrideText: undefined,
      },
    ])
  }
  return rewriteCues(track, changes)
}

export function splitLine(track: Track, row: CueRowRef, playhead: number, caret?: number) {
  const { item, cue } = row
  const at = Math.round(playhead - item.startMs)
  if (track.locked || item.locked || at <= cue.startMs || at >= cue.endMs) return track
  const text = cue.overrideText ?? cue.text
  const index = splitPoint(text, caret, (at - cue.startMs) / (cue.endMs - cue.startMs))
  if (!index) return track
  const left = { ...cue, endMs: at, text: text.slice(0, index).trimEnd(), overrideText: undefined }
  const right = {
    ...cue,
    id: crypto.randomUUID(),
    startMs: at,
    text: text.slice(index).trimStart(),
    overrideText: undefined,
  }
  return rewriteCues(track, new Map([[address(row), [left, right]]]))
}

export function joinLines(track: Track, first: CueRowRef, second?: CueRowRef) {
  if (!second || track.locked || first.item.locked || first.item !== second.item) return track
  const a = first.cue,
    b = second.cue
  const text = [a.overrideText ?? a.text, b.overrideText ?? b.text].filter(Boolean).join('\n')
  const cue = { ...a, endMs: Math.max(a.endMs, b.endMs), text, overrideText: undefined }
  return rewriteCues(
    track,
    new Map([
      [address(first), [cue]],
      [address(second), []],
    ]),
  )
}

export function removeLines(track: Track, rows: CueRowRef[]) {
  if (!rows.length || track.locked || rows.some((row) => row.item.locked)) return track
  return rewriteCues(track, new Map(rows.map((row) => [address(row), []])))
}

const spanOf = ({ item, cue }: CueRowRef) =>
  `${item.startMs + cue.startMs}-${item.startMs + cue.endMs}`

/** Removes lines and their translations, which are the lines with the same times in other tracks. */
export function removeLinesInAllTracks(tracks: Track[], trackId: string, rows: CueRowRef[]) {
  const spans = new Set(rows.map(spanOf))
  return tracks.map((track) => {
    if (track.id === trackId) return removeLines(track, rows)
    const translated = track.items.flatMap((item) =>
      item.data?.mediaType === 'text' && !item.locked
        ? (item.data.cues ?? []).map((cue, index) => ({ item, cue, index }))
        : [],
    )
    return removeLines(
      track,
      translated.filter((row) => spans.has(spanOf(row))),
    )
  })
}
