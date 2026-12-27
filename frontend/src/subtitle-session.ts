import type {
  TimelineEditorDocument,
  TimelineEditorSelection,
  TimelineWorkbenchAsset,
} from '@moritzbrantner/timeline-editor'
import type { TimelineAudioItemData } from '@moritzbrantner/timeline-editor/audio'
import type { TimelineTextItemData } from '@moritzbrantner/timeline-editor/text'

import { readAssPresentation } from '../../site/shared/ass-presentation'
import type { SubtitleStyle } from '../../site/shared/subtitle-style'
import type { ReferenceVideoAudio } from './reference-video-audio'
import { clearCueStyle } from './subtitle-style'

export type TimelineItemData = TimelineTextItemData | TimelineAudioItemData
export type SubtitleAsset = TimelineWorkbenchAsset<TimelineTextItemData>
export type SubtitleDocument = TimelineEditorDocument<Record<string, unknown>, TimelineItemData> & {
  masterStyle?: SubtitleStyle
}

export type SubtitleSession = {
  assets: SubtitleAsset[]
  document: SubtitleDocument
  selection: TimelineEditorSelection
}

function getLastCueEndMs(asset: SubtitleAsset): number {
  return Math.max(0, ...(asset.data?.cues ?? []).map((cue) => cue.endMs))
}

export function speakerIndex(cues: readonly { actor?: string }[]) {
  const counts = new Map<string, number>()
  for (const cue of cues) {
    const actor = cue.actor?.trim()
    if (actor) counts.set(actor, (counts.get(actor) ?? 0) + 1)
  }
  return counts
}

export type SpeakerEdit = {
  trackId: string
  name: string
  target: { actor: string } | { itemId: string; index: number }
}

export function editSpeaker(document: SubtitleDocument, { trackId, name, target }: SpeakerEdit) {
  const track = document.tracks.find((entry) => entry.id === trackId)
  if (!track || track.locked) return document
  const actor = name.trim() || undefined
  let changed = false
  const items = track.items.map((item) => {
    if (item.data?.mediaType !== 'text' || item.locked) return item
    const cues = item.data.cues?.map((cue, index) => {
      const match =
        'actor' in target
          ? cue.actor?.trim() === target.actor
          : item.id === target.itemId && index === target.index
      if (!match || actor === cue.actor) return cue
      changed = true
      return { ...cue, actor }
    })
    return { ...item, data: { ...item.data, cues } }
  })
  if (!changed) return document
  const updated = refreshSpeakers({ ...track, items })
  return { ...document, tracks: document.tracks.map((entry) => (entry === track ? updated : entry)) }
}

// The timeline can remove or move whole clips independently of the cue editor.
export function syncSpeakerLabels(before: SubtitleDocument, after: SubtitleDocument) {
  if (before.tracks === after.tracks) return after
  let changed = false
  const tracks = after.tracks.map((track, i) => {
    if (track.items === before.tracks[i]?.items || !Array.isArray(track.data?.speakers)) return track
    const next = refreshSpeakers(track)
    if (next !== track) changed = true
    return next
  })
  return changed ? { ...after, tracks } : after
}

function refreshSpeakers(track: SubtitleDocument['tracks'][number]) {
  const cues = track.items.flatMap((item) =>
    item.data?.mediaType === 'text' ? (item.data.cues ?? []) : [],
  )
  const speakers = [...speakerIndex(cues).keys()]
  const previous = track.data?.speakers
  if (
    Array.isArray(previous) &&
    previous.length === speakers.length &&
    previous.every((name, i) => name === speakers[i])
  ) {
    return track
  }
  const base = track.data?.exportLabel
  const label = typeof base === 'string' ? getTrackLabel(base, speakers) : track.label
  return {
    ...track,
    label,
    data: { ...track.data, speakers },
    items: track.items.map((item) => (item.label === track.label ? { ...item, label } : item)),
  }
}

function getSpeakerSummary(speakers: string[]): string | undefined {
  if (speakers.length === 0) {
    return undefined
  }

  const visible = speakers.slice(0, 3)
  const remaining = speakers.length - visible.length

  return remaining > 0 ? `${visible.join(', ')} +${remaining}` : visible.join(', ')
}

function getTrackLabel(label: string, speakers: string[]): string {
  const speakerSummary = getSpeakerSummary(speakers)
  return speakerSummary ? `${label} · ${speakerSummary}` : label
}

function createReferenceAudioTrack(
  referenceVideoDurationMs: number,
  referenceAudio: ReferenceVideoAudio,
) {
  const trackId = 'reference-audio'

  return {
    id: trackId,
    label: referenceAudio.label,
    kind: 'audio',
    acceptsItemKinds: ['audio'],
    height: 74,
    locked: true,
    data: { role: 'reference-audio' },
    items: [
      {
        id: 'reference-audio-item',
        trackId,
        label: referenceAudio.label,
        color: '#334761',
        startMs: 0,
        durationMs: Math.max(referenceVideoDurationMs, 1),
        kind: 'audio',
        locked: true,
        data: {
          mediaType: 'audio' as const,
          color: '#82d9e8',
          waveform: referenceAudio.waveform,
          channels: referenceAudio.channels,
          sampleRate: referenceAudio.sampleRate,
        },
      },
    ],
  }
}

export function attachReferenceAudio(
  document: SubtitleDocument,
  referenceVideoDurationMs: number,
  referenceAudio: ReferenceVideoAudio,
): SubtitleDocument {
  return {
    ...document,
    tracks: [
      createReferenceAudioTrack(referenceVideoDurationMs, referenceAudio),
      ...document.tracks.filter((track) => track.id !== 'reference-audio'),
    ],
  }
}

export function buildSubtitleSession(
  referenceVideoDurationMs: number,
  assets: SubtitleAsset[],
  referenceAudio?: ReferenceVideoAudio,
  existingStyle?: SubtitleStyle,
): SubtitleSession {
  let masterStyle = existingStyle
  const subtitleTracks = assets.map((asset) => {
    let data = asset.data
    if (data?.format === 'ass' && data.text) {
      const presentation = readAssPresentation(data.text)
      masterStyle ??= presentation.master
      data = {
        ...data,
        cues: data.cues?.map((cue, index) => {
          const { style, effects } = presentation.cue(index, masterStyle)
          return { ...clearCueStyle(cue), ...style, ...(effects && { effects }) }
        }),
      }
    }
    const trackId = `subtitle-${asset.id}`
    const speakers = [...speakerIndex(asset.data?.cues ?? []).keys()]
    const trackLabel = getTrackLabel(asset.label, speakers)
    const cueSequenceDurationMs = Math.max(getLastCueEndMs(asset), 1)

    return {
      id: trackId,
      label: trackLabel,
      kind: 'text',
      acceptsItemKinds: ['text', 'subtitle', 'caption'],
      height: 44,
      data: {
        exportLabel: asset.label,
        speakers,
      },
      items: [
        {
          id: `${asset.id}-item`,
          trackId,
          label: trackLabel,
          startMs: 0,
          durationMs: cueSequenceDurationMs,
          kind: 'text',
          color: asset.color,
          data,
        },
      ],
    }
  })
  const itemIds = subtitleTracks.flatMap((track) => track.items.map((item) => item.id))
  const trackIds = subtitleTracks.map((track) => track.id)
  const baseDocument: SubtitleDocument = {
    masterStyle,
    durationMs: Math.max(referenceVideoDurationMs, ...assets.map(getLastCueEndMs), 1_000),
    currentTimeMs: 0,
    tracks: subtitleTracks,
  }

  return {
    assets,
    document: referenceAudio
      ? attachReferenceAudio(baseDocument, referenceVideoDurationMs, referenceAudio)
      : baseDocument,
    selection: {
      itemIds,
      anchorItemId: itemIds[0],
      trackIds,
    },
  }
}

export function createEmptySubtitleDocument(): SubtitleDocument {
  return {
    durationMs: 30_000,
    currentTimeMs: 0,
    tracks: [],
  }
}
