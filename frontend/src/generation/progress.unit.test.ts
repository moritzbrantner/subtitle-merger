import { expect, it } from 'vitest'

import { advanceProgress, millisecondsLeft, planProgress } from './progress'

it('moves through the planned steps and keeps model setup with its step', () => {
  let progress = planProgress({ alignment: true, diarize: false, targetLanguages: ['de'] })
  const states = () => progress.steps.map(({ phase, state }) => `${phase}:${state}`)
  progress = advanceProgress(progress, { phase: 'downloadingModels', percent: 10 }, 0)
  expect(states()).toEqual(['transcribing:active', 'aligning:waiting', 'translating:waiting'])
  progress = advanceProgress(progress, { phase: 'aligning' }, 5000)
  progress = advanceProgress(progress, { phase: 'loadingModels' }, 6000)
  expect(states()).toEqual(['transcribing:done', 'aligning:active', 'translating:waiting'])
  expect(progress.steps[0]).toMatchObject({ startedAt: 0, endedAt: 5000 })
  // A late report from an earlier step must not move the list backwards.
  expect(advanceProgress(progress, { phase: 'transcribing', percent: 90 }, 7000)).toBe(progress)
})

it('estimates the time left from measured progress of the same activity', () => {
  let progress = planProgress({ alignment: false, diarize: false, targetLanguages: [] })
  progress = advanceProgress(progress, { phase: 'transcribing', percent: 0 }, 1000)
  expect(millisecondsLeft(progress, 1000)).toBeUndefined()
  progress = advanceProgress(progress, { phase: 'transcribing', percent: 25 }, 11_000)
  expect(millisecondsLeft(progress, 11_000)).toBe(30_000)
  // Without news the time counts down instead of growing.
  progress = advanceProgress(progress, { phase: 'transcribing', percent: 25 }, 15_000)
  expect(millisecondsLeft(progress, 16_000)).toBe(25_000)
  expect(millisecondsLeft(progress, 42_000)).toBeUndefined()
  progress = advanceProgress(progress, { phase: 'loadingModels' }, 12_000)
  expect(millisecondsLeft(progress, 12_000)).toBeUndefined()
})
