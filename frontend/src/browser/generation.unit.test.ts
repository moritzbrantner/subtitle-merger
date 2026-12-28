import { describe, expect, it } from 'vitest'

import { createProgressReader } from './generation'
import { helsinkiLegs } from './translation'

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
