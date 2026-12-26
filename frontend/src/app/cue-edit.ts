import type { TimelineEditorCommand } from '@moritzbrantner/timeline-editor'
import type { TimelineTextCue } from '@moritzbrantner/timeline-editor/text'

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
