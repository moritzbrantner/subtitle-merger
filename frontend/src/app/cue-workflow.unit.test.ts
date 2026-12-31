import { expect, it } from 'vitest'

import { readAssPresentation } from '../../../site/shared/ass-presentation'
import { distribute, effectFrame, partsForText } from '../../../site/shared/cue-effects'
import {
  initialTools,
  overlapPlan,
  replacementPlan,
  repeatedRuns,
  shiftedLines,
  splitPoint,
} from '../../../site/shared/cue-tools'
import { assDialogueText } from '../../../site/shared/subtitle-style'
import { exportSubtitleTrack } from '../subtitle-export'
import { getActiveSubtitlePreviewCues } from '../subtitle-preview'
import { buildSubtitleSession } from '../subtitle-session'
import { importCaptions } from '../video-load'
import { manualTrack, removeLines, removeLinesInAllTracks, splitLine } from './cue-edit'

const lines = [
  { startMs: 150, endMs: 400, text: 'One' },
  { startMs: 0, endMs: 250, text: '{\\fnOne}ONE\\NOne' },
  { startMs: 0, endMs: 225, text: '<i>One</i>' },
]
it('replaces literals without changing markup, overrides, or line break tags', () => {
  const plan = replacementPlan(lines, { ...initialTools, query: 'One', replacement: '$&' })
  expect(plan.changes.map((c) => c.text)).toEqual(['$&', '{\\fnOne}$&\\N$&', '<i>$&</i>'])
  expect(
    replacementPlan(lines, { ...initialTools, query: 'one', matchCase: true }).changes,
  ).toHaveLength(0)
  expect(replacementPlan(lines, { ...initialTools, query: 'i' }).changes).toHaveLength(0)
})
it('fixes overlaps in time order and refuses shifts outside the available range', () => {
  expect(overlapPlan(lines).map((change) => [change.index, change.endMs])).toEqual([
    [1, 150],
    [2, 150],
  ])
  expect(shiftedLines(lines, -1, 900)).toEqual([])
  expect(shiftedLines(lines, 100, 499)).toEqual([])
  expect(shiftedLines(lines, 100, 500)[1]).toMatchObject({ startMs: 100, endMs: 350 })
})
it('prefers the chosen character boundary and falls back to word breaks', () => {
  expect(splitPoint('Ready Set Go', 5, 0.8)).toBe(5)
  expect(splitPoint('Ready Set Go', undefined, 0.8)).toBe(9)
  expect(splitPoint('A😀B', 2, 0.5)).toBeUndefined()
})
it('distributes whole centiseconds and retains existing timings through word edits', () => {
  const karaoke = { parts: distribute('A  B\nC', 1000), mode: 'kf' as const, pending: '#123456' }
  expect(karaoke.parts.map((p) => p.cs)).toEqual([33, 34, 33])
  expect(partsForText(karaoke, 'A different word', 1000).map((p) => p.cs)).toEqual([33, 34, 33])
  expect(assDialogueText('A  B\nC', {}, undefined, undefined, { karaoke }, 1000)).toEqual(
    '{\\2c&H563412&}{\\kf33}A  {\\kf34}B\\N{\\kf33}C',
  )
})
it('converts source canvas coordinates and samples motion at the item-relative playhead', () => {
  const source = String.raw`[Script Info]
ScriptType: v4.00+
PlayResX: 640
PlayResY: 360
[V4+ Styles]
Format: Name, Fontname, Fontsize, SecondaryColour
Style: Default,Arial,40,&H00332211
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.50,0:00:02.50,Default,,0,0,0,,{\move(160,180,480,180,500,1500)\fad(200,100)\k50}Hel{\k150}lo`
  const effects = readAssPresentation(source).cue(0).effects
  expect(effects?.karaoke?.pending).toBe('#112233')
  expect(effects?.karaoke?.parts).toEqual([
    { cs: 50, text: 'Hel' },
    { cs: 150, text: 'lo' },
  ])
  expect(effectFrame(effects, 100, 2000)).toEqual({
    opacity: 0.5,
    point: { xPercent: 25, yPercent: 50 },
  })
  expect(effectFrame(effects, 1950, 2000)).toEqual({
    opacity: 0.5,
    point: { xPercent: 75, yPercent: 50 },
  })
  const asset = importCaptions(new File([source], 'motion.ass'), source, 5000)
  const { document } = buildSubtitleSession(5000, [asset])
  document.tracks[0]!.items[0]!.startMs = 1000
  expect(getActiveSubtitlePreviewCues(document, 2500)[0]?.cue).toMatchObject({
    positionX: 50,
    positionY: 50,
  })
  expect(exportSubtitleTrack(document, document.tracks[0]!.id, 'ass').text).toContain(
    '\\move(480,540,1440,540,500,1500)',
  )
  expect(exportSubtitleTrack(document, document.tracks[0]!.id, 'srt').text).toContain('\nHello\n')
})

it('splits only the selected copy of a reused timeline clip', () => {
  const asset = manualTrack('Voices', 5000, 0)
  const track = buildSubtitleSession(5000, [asset]).document.tracks[0]!
  const item = track.items[0]!
  const cue = asset.data!.cues![0]!
  cue.text = 'Left right'
  const copy = { ...item, id: 'second', startMs: 2000 }
  track.items.push(copy)
  const edited = splitLine(track, { item: copy, cue, index: 0 }, 3000, 4)
  expect(edited.items[0]).toBe(item)
  expect(edited.items[1]!.data).toMatchObject({
    cues: [
      { text: 'Left', endMs: 1000 },
      { text: 'right', startMs: 1000 },
    ],
  })
})

const spoken = (...texts: string[]) => texts.map((text) => ({ text }))
it('finds loops of one or several lines despite case, punctuation and markup', () => {
  expect(repeatedRuns(spoken('Hi.', "I don't hear.", "i don't hear", "<i>I don't hear!</i>", 'Bye'))).toEqual(
    [{ index: 1, length: 3, period: 1, key: 'i don t hear' }],
  )
  expect(repeatedRuns(spoken('A', 'B', 'A', 'B', 'A', 'B', 'A', 'C', 'C', 'C'))).toMatchObject([
    { index: 0, length: 7, period: 2 },
    { index: 7, length: 3, period: 1 },
  ])
})
it('leaves pairs, separated repeats and lines without words alone', () => {
  expect(repeatedRuns(spoken('No', 'No', 'Yes', 'No', '', '', '', '♪', '♪', '♪'))).toEqual([])
})
it('removes only the chosen lines and respects locked tracks', () => {
  const asset = manualTrack('Voices', 5000, 0)
  asset.data!.cues = [0, 1000, 2000, 3000].map((startMs, i) => ({
    startMs,
    endMs: startMs + 900,
    text: 'Line ' + i,
  }))
  const track = buildSubtitleSession(5000, [asset]).document.tracks[0]!
  const item = track.items[0]!
  const rows = asset.data!.cues.map((cue, index) => ({ item, cue, index })).slice(1, 3)
  expect(removeLines(track, rows).items[0]!.data).toMatchObject({
    cues: [{ text: 'Line 0' }, { text: 'Line 3', startMs: 3000 }],
  })
  const locked = { ...track, locked: true }
  expect(removeLines(locked, rows)).toBe(locked)
})
it('removes the translations of removed lines and keeps other lines', () => {
  const [source, translation, other, locked] = [0, 0, 50, 0].map((shiftMs, index) => {
    const asset = manualTrack('Track ' + index, 5000, 0)
    asset.data!.cues = [0, 1000, 2000].map((startMs, i) => ({
      startMs: startMs + shiftMs,
      endMs: startMs + 900,
      text: 'Line ' + i,
    }))
    const track = buildSubtitleSession(5000, [asset]).document.tracks[0]!
    return { ...track, id: 'track-' + index, locked: index === 3 }
  })
  const item = source!.items[0]!
  if (item.data?.mediaType !== 'text') throw new Error('Expected subtitle clip')
  const rows = item.data.cues!.map((cue, index) => ({ item, cue, index })).slice(1)
  const tracks = [source!, translation!, other!, locked!]
  const result = removeLinesInAllTracks(tracks, source!.id, rows)
  for (const track of result.slice(0, 2)) {
    expect(track.items[0]!.data).toMatchObject({ cues: [{ text: 'Line 0' }] })
  }
  expect(result[2]).toBe(other)
  expect(result[3]).toBe(locked)
})
