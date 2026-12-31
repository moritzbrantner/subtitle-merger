import { undoTimelineEditorHistory } from '@moritzbrantner/timeline-editor'
import { expect, it } from 'vitest'

import { exportSubtitleTrack } from '../subtitle-export'
import { buildSubtitleSession } from '../subtitle-session'
import { cueCommand, formatTime, manualTrack, parseTime, stepPosition } from './cue-edit'
import {
  createSubtitleEditorSessionInitialState,
  reduceSubtitleEditorSession,
} from './useSubtitleEditorSession'

it('accepts precise subtitle timestamps and rejects incomplete or impossible drafts', () => {
  for (const ms of [0, 5, 60000, 3723456, 92100450]) {
    expect(parseTime(formatTime(ms))).toBe(ms)
  }
  expect(parseTime('0:02,4')).toBe(2400)
  for (const value of ['', '-1:05', '0:60', '00:01.', '00:00.0023']) {
    expect(parseTime(value)).toBeUndefined()
  }
})

it('shares timed edits and undo with the timeline and exporter', () => {
  const session = buildSubtitleSession(9000, [manualTrack('Interview', 9000, 250)])
  const state = { ...createSubtitleEditorSessionInitialState(), ...session }
  const track = state.document.tracks[0]
  const command = cueCommand(track.items[0], 0, { startMs: 503, endMs: 3505, text: 'Changed' })
  const next = reduceSubtitleEditorSession(state, { type: 'edit', command })
  expect(exportSubtitleTrack(next.document, track.id, 'srt').text).toContain(
    '00:00:00,503 --> 00:00:03,505\nChanged',
  )
  expect(undoTimelineEditorHistory(next.history).document).toEqual(state.document)
})

it('steps at the measured frame rate without drift and bounds audio steps', () => {
  let time = 0
  for (let frame = 0; frame < 24; frame++) {
    time = stepPosition(time, 1, 2000, 24)
  }
  expect(time).toBe(1000)
  expect(stepPosition(time, -1, 2000, 24)).toBe(958)
  expect(stepPosition(0, -1, 2000)).toBe(0)
  expect(stepPosition(50, 1, 2000)).toBe(60)
  expect(stepPosition(50, 1, 52)).toBe(52)
})

it('renames a speaker across clips in one undoable edit and exports the new labels', () => {
  const session = buildSubtitleSession(9000, [manualTrack('Interview', 9000, 0)])
  const track = session.document.tracks[0]
  const item = track.items[0]
  if (item.data?.mediaType !== 'text') throw new Error('Expected subtitle clip')
  item.data.cues = [{ startMs: 0, endMs: 1000, text: 'Hello', actor: 'A' }]
  track.items.push({ ...item, id: 'second', startMs: 2000 })
  const state = { ...createSubtitleEditorSessionInitialState(), ...session }
  const renamed = reduceSubtitleEditorSession(state, {
    type: 'speaker',
    change: { trackId: track.id, target: { actor: 'A' }, name: 'Lina' },
  })
  expect(renamed.document.tracks[0].label).toBe('Interview · Lina')
  expect(
    exportSubtitleTrack(renamed.document, track.id, 'srt', undefined, true).text.match(/Lina: Hello/g),
  ).toHaveLength(2)
  expect(
    exportSubtitleTrack(renamed.document, track.id, 'webvtt').text.match(/<v Lina>Hello/g),
  ).toHaveLength(2)
  expect(undoTimelineEditorHistory(renamed.history).document).toEqual(state.document)
  const removed = renamed.document.tracks[0].items.reduce(
    (current, clip) =>
      reduceSubtitleEditorSession(current, { type: 'edit', command: cueCommand(clip, 0) }),
    renamed,
  )
  expect(removed.document.tracks[0].label).toBe('Interview')
})
