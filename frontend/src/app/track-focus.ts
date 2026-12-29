import type { TimelineEditorSelection } from '@moritzbrantner/timeline-editor'

import type { SubtitleDocument } from '../subtitle-session'

type Track = SubtitleDocument['tracks'][number]

export const isTextTrack = (track: Track) =>
  track.items.some((item) => item.data?.mediaType === 'text')

/** Keeps the edited track until another subtitle track is selected. */
export function chooseActiveTrack(
  document: SubtitleDocument,
  selection: TimelineEditorSelection,
  previous?: string,
) {
  const tracks = document.tracks.filter(isTextTrack)
  const selected = tracks.filter(
    (track) =>
      selection.trackIds?.includes(track.id) ||
      track.items.some((item) => selection.itemIds.includes(item.id)),
  )
  const keep = (list: Track[]) => list.find((track) => track.id === previous)
  return (keep(selected) ?? selected[0] ?? keep(tracks) ?? tracks[0])?.id
}

/** The timeline sees the other subtitle tracks as locked. The document itself stays unlocked. */
export function lockOtherTracks(document: SubtitleDocument, activeId?: string): SubtitleDocument {
  const others = (track: Track) => track.id !== activeId && !track.locked && isTextTrack(track)
  if (!document.tracks.some(others)) return document
  return {
    ...document,
    tracks: document.tracks.map((track) => (others(track) ? { ...track, locked: true } : track)),
  }
}

/** Removes those locks again from a document that comes back from the timeline. */
export function unlockOtherTracks(
  incoming: SubtitleDocument,
  current: SubtitleDocument,
  activeId?: string,
): SubtitleDocument {
  const locked = new Set(current.tracks.filter((track) => track.locked).map((track) => track.id))
  const added = (track: Track) =>
    track.locked && track.id !== activeId && !locked.has(track.id) && isTextTrack(track)
  if (!incoming.tracks.some(added)) return incoming
  return {
    ...incoming,
    tracks: incoming.tracks.map((track) => (added(track) ? { ...track, locked: undefined } : track)),
  }
}

export function selectionWithin(
  document: SubtitleDocument,
  selection: TimelineEditorSelection,
  activeId?: string,
): TimelineEditorSelection {
  const others = document.tracks.filter((track) => track.id !== activeId && isTextTrack(track))
  const items = new Set(others.flatMap((track) => track.items.map((item) => item.id)))
  const tracks = new Set(others.map((track) => track.id))
  if (
    !selection.itemIds.some((id) => items.has(id)) &&
    !selection.trackIds?.some((id) => tracks.has(id))
  ) {
    return selection
  }
  const itemIds = selection.itemIds.filter((id) => !items.has(id))
  return {
    ...selection,
    itemIds,
    anchorItemId: itemIds.find((id) => id === selection.anchorItemId) ?? itemIds[0],
    trackIds: selection.trackIds?.filter((id) => !tracks.has(id)),
  }
}
