import type { TimelineTextCue } from '@moritzbrantner/timeline-editor/text'
import { memo } from 'react'

// Keep the library's clip handles and selection. Cue positions are relative to the clip.
export const CueStrip = memo(function CueStrip({
  duration,
  cues,
  color,
}: {
  duration: number
  cues: TimelineTextCue[]
  color?: string
}) {
  if (duration <= 0) {
    return null
  }
  return (
    <span className="cue-strip">
      {cues.map((cue, index) => (
        <span
          key={cue.id ?? index}
          style={{
            left: (cue.startMs / duration) * 100 + '%',
            width: ((cue.endMs - cue.startMs) / duration) * 100 + '%',
            backgroundColor: color,
          }}
        >
          {cue.overrideText ?? cue.text}
        </span>
      ))}
    </span>
  )
})
