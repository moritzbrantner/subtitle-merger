import { Eye, EyeOff, Lock, LockOpen } from 'lucide-react'

import type { AppMessages } from '../localization'
import type { useSubtitleEditorSession } from './useSubtitleEditorSession'

/** Chooses the track to edit and the tracks shown over the picture. */
export function TrackBar({
  messages,
  editor,
}: {
  messages: AppMessages
  editor: ReturnType<typeof useSubtitleEditorSession>
}) {
  const { tracks, activeTrack, hiddenTrackIds, singleTrack } = editor
  if (!tracks.length) return null
  return (
    <div className="track-bar" role="group" aria-label={messages.tracks}>
      {tracks.map((track) => {
        const hidden = hiddenTrackIds.includes(track.id)
        const name =
          typeof track.data?.exportLabel === 'string' ? track.data.exportLabel : track.label
        const toggle = `${hidden ? messages.showTrack : messages.hideTrack}: ${name}`
        return (
          <span key={track.id} data-hidden={hidden || undefined}>
            <button
              className="track-name"
              title={messages.editTrack}
              aria-label={`${messages.editTrack}: ${name}`}
              aria-pressed={track === activeTrack}
              onClick={() => editor.selectTrack(track.id)}
            >
              {name}
            </button>
            <button title={toggle} aria-label={toggle} onClick={() => editor.toggleTrack(track.id)}>
              {hidden ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </span>
        )
      })}
      {tracks.length > 1 && (
        <button
          title={messages.singleTrackHint}
          aria-label={messages.singleTrack}
          aria-pressed={singleTrack}
          onClick={editor.toggleSingleTrack}
        >
          {singleTrack ? <Lock size={14} /> : <LockOpen size={14} />}
        </button>
      )}
    </div>
  )
}
