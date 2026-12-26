import {
  timelineEditorMaxPixelsPerSecond,
  timelineEditorMinPixelsPerSecond,
  timelineEditorTrackHeaderWidthPx,
} from '@moritzbrantner/timeline-editor'

export function getFitTimelinePixelsPerSecond(
  durationMs: number,
  editorViewportWidthPx: number,
): number {
  if (durationMs <= 0 || editorViewportWidthPx <= timelineEditorTrackHeaderWidthPx) {
    return timelineEditorMinPixelsPerSecond
  }

  const durationSeconds = durationMs / 1_000
  // Leave room for the last tick, including its margin and wider system fonts.
  const hourDigits = String(Math.floor(durationSeconds / 3600)).length
  const timelineEndLabelGutterPx = 64 + (hourDigits - 1) * 7
  const timelineWidthPx =
    editorViewportWidthPx - timelineEditorTrackHeaderWidthPx - timelineEndLabelGutterPx

  return Math.min(Math.max(timelineWidthPx, 1) / durationSeconds, timelineEditorMaxPixelsPerSecond)
}
