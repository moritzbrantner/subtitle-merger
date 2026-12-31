import {
  timelineEditorMaxPixelsPerSecond,
  timelineEditorMinPixelsPerSecond,
  timelineEditorTrackHeaderWidthPx,
} from '@moritzbrantner/timeline-editor'
import { describe, expect, it } from 'vitest'

import { getFitTimelinePixelsPerSecond } from './timeline-viewport'

describe('getFitTimelinePixelsPerSecond', () => {
  it.each([
    [5400, 64],
    [36000, 71],
  ])('leaves room for the last tick at %i seconds', (seconds, gap) => {
    const zoom = getFitTimelinePixelsPerSecond(seconds * 1000, 1100)
    expect(1100 - timelineEditorTrackHeaderWidthPx - seconds * zoom).toBeCloseTo(gap)
  })

  it('keeps the package default until the timeline has a measurable width', () => {
    expect(getFitTimelinePixelsPerSecond(5_400_000, 0)).toBe(timelineEditorMinPixelsPerSecond)
  })

  it('does not move the minimum beyond the maximum zoom for a short video', () => {
    expect(getFitTimelinePixelsPerSecond(1_000, 1_100)).toBe(timelineEditorMaxPixelsPerSecond)
  })
})
