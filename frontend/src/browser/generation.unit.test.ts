import { describe, expect, it } from 'vitest'

import { applyAlignment, doubtfulLines } from './alignment'
import { createProgressReader } from './generation'
import { helsinkiLegs } from './translation'

describe('applyAlignment', () => {
  it('moves matched lines and fits unmatched lines between them', () => {
    const cues = [0, 1000, 2000].map((startMs, index) => ({
      startMs,
      endMs: startMs + 1000,
      text: String(index),
    }))
    const times = [
      { startSeconds: 0.4, endSeconds: 1.2, confidence: 0.9 },
      null,
      { startSeconds: 1.8, endSeconds: 2.5, confidence: 0.1 },
    ]
    expect(applyAlignment(cues, times).map(({ startMs, endMs }) => [startMs, endMs])).toEqual([
      [400, 1200],
      [1200, 1800],
      [1800, 2500],
    ])
    expect(applyAlignment(cues, [null, null, null])).toEqual(cues)
    expect(doubtfulLines(times)).toBe('2–3')
    expect(doubtfulLines([times[0], times[2], times[0], times[2]])).toBe('2, 4')
  })
})

describe('helsinkiLegs', () => {
  it('uses one model with English and two without it', () => {
    expect(helsinkiLegs('de', 'en')).toEqual([['de', 'en']])
    expect(helsinkiLegs('de', 'fr')).toEqual([
      ['de', 'en'],
      ['en', 'fr'],
    ])
  })

  it('leaves languages without a pinned model to the browser', () => {
    expect(helsinkiLegs('en', 'it')).toBeUndefined()
    expect(helsinkiLegs('pl', 'de')).toBeUndefined()
    expect(helsinkiLegs('en', 'en')).toBeUndefined()
  })
})

describe('createProgressReader', () => {
  it('sums model files and ignores loading reports once work has started', () => {
    const read = createProgressReader()
    read({ stage: 'model', detail: { file: 'a', loaded: 10, total: 10 } })
    expect(read({ stage: 'model', detail: { file: 'b', loaded: 0, total: 30 } })).toEqual({
      state: 'running',
      phase: 'downloadingModels',
      percent: 25,
    })
    expect(read({ stage: 'diarize', detail: { percent: 50 } })).toMatchObject({
      phase: 'diarizing',
      percent: 50,
    })
    expect(read({ stage: 'model' })).toBeUndefined()
  })
})
