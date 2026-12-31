import {
  getTimelineTextCuesAt,
  type TimelineTextAlignment,
  type TimelineTextCue,
} from '@moritzbrantner/timeline-editor/text'

import { effectFrame, type EffectCue } from '../../site/shared/cue-effects'
import { resolveStyle, type SubtitleStyle } from '../../site/shared/subtitle-style'
import type { SubtitleDocument } from './subtitle-session'
import { cueOverrides } from './subtitle-style'

export type ActiveSubtitlePreviewCue = {
  key: string
  trackId: string
  trackLabel: string
  elapsed: number
  opacity: number
  cue: TimelineTextCue & EffectCue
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
        const elapsed = offsetMs - cue.startMs
        const { point, opacity } = effectFrame(
          (cue as EffectCue).effects,
          elapsed,
          cue.endMs - cue.startMs,
        )
        const style = resolveStyle(document.masterStyle, cueOverrides(data, cue))
        const cueIdentity = cue.id ?? `${cue.startMs}-${cue.endMs}-${index}`

        return {
          key: `${track.id}-${item.id}-${cueIdentity}`,
          trackId: track.id,
          trackLabel: track.label,
          elapsed,
          opacity,
          cue: point ? { ...cue, positionX: point.xPercent, positionY: point.yPercent } : cue,
          style,
          alignment: style.alignment,
        }
      })
    }),
  )
}
