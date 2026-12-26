import {
  getTimelineTextStyleForCue,
  type TimelineTextCue,
  type TimelineTextItemData,
  type TimelineTextStyle,
} from '@moritzbrantner/timeline-editor/text'

import { alignments, defaultStyle, type Overrides } from '../../site/shared/subtitle-style'

function properties(source?: TimelineTextStyle | TimelineTextCue) {
  const result: Overrides = {}
  if (!source) return result
  for (const key of Object.keys(defaultStyle) as (keyof Overrides)[]) {
    if (key === 'alignment') {
      if (!source.alignment) continue
      result.alignment = alignments.find(
        (a) => a === source.alignment || a === 'bottom-' + source.alignment,
      )
    } else if (key in source && source[key as keyof typeof source] !== undefined) {
      Object.assign(result, { [key]: (source as Overrides)[key] })
    }
  }
  return result
}

export function cueOverrides(data: TimelineTextItemData, cue: TimelineTextCue): Overrides {
  return { ...properties(getTimelineTextStyleForCue(data, cue)), ...properties(cue) }
}

export function clearCueStyle(cue: TimelineTextCue) {
  const copy = { ...cue }
  for (const key of Object.keys(defaultStyle)) Reflect.deleteProperty(copy, key)
  delete copy.styleName
  return copy
}
