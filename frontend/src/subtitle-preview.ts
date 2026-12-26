import {
  getTimelineTextCuesAt,
  type TimelineTextAlignment,
  type TimelineTextCue,
} from '@moritzbrantner/timeline-editor/text'

import { resolveStyle, type SubtitleStyle } from '../../site/shared/subtitle-style'
import type { SubtitleDocument } from './subtitle-session'
import { cueOverrides } from './subtitle-style'

export type ActiveSubtitlePreviewCue = {
  key: string
  trackId: string
  trackLabel: string
  cue: TimelineTextCue
  style: SubtitleStyle
  alignment: TimelineTextAlignment
}

export function getActiveSubtitlePreviewCues(
  document: SubtitleDocument,
  currentTimeMs: number,
): ActiveSubtitlePreviewCue[] {
  return document.tracks.flatMap((track) =>
    track.items.flatMap((item) => {
      const data = item.data

      if (
        data?.mediaType !== 'text' ||
        currentTimeMs < item.startMs ||
        currentTimeMs > item.startMs + item.durationMs
      ) {
        return []
      }

      const offsetMs = Math.max(0, currentTimeMs - item.startMs)
      return getTimelineTextCuesAt(data, offsetMs).map((cue, index) => {
        const style = resolveStyle(document.masterStyle, cueOverrides(data, cue))
        const cueIdentity = cue.id ?? `${cue.startMs}-${cue.endMs}-${index}`

        return {
          key: `${track.id}-${item.id}-${cueIdentity}`,
          trackId: track.id,
          trackLabel: track.label,
          cue,
          style,
          alignment: style.alignment,
        }
      })
    }),
  )
}
