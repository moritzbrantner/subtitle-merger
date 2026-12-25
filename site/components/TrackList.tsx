import { languageName, trackTimeRange } from "../lib/track-summary";
import type { Track } from "../lib/types";

type Props = {
  tracks: Track[];
  disabled: boolean;
  onToggleTrack: (trackId: string) => void;
  onMoveTrack: (trackId: string, direction: -1 | 1) => void;
  onRemoveTrack: (trackId: string) => void;
};

function describeTrack(track: Track) {
  const language = languageName(track.language);
  return [
    ...(track.origin === "embedded" ? ["from the video"] : []),
    ...(track.origin === "generated" ? ["created from speech"] : []),
    ...(language ? [language] : []),
    /^(web)?vtt$/i.test(track.format) ? "WebVTT" : track.format.toUpperCase(),
    track.cues.length === 1 ? "1 line of text" : `${track.cues.length} lines of text`,
    trackTimeRange(track),
  ].join(" · ");
}

export function TrackList({
  tracks,
  disabled,
  onToggleTrack,
  onMoveTrack,
  onRemoveTrack,
}: Props) {
  return (
    <ul className="track-list" aria-label="Added subtitles">
      {tracks.map((track, index) => (
        <li key={track.id} className={track.enabled ? undefined : "is-off"}>
          <label className="track-list-name">
            <input
              type="checkbox"
              checked={track.enabled}
              aria-label={`Include ${track.title} in the merged file`}
              onChange={() => onToggleTrack(track.id)}
            />
            <span>
              <strong>{track.title}</strong>
              <small>
                {describeTrack(track)}
                {track.enabled ? "" : " · left out of the merged file"}
              </small>
            </span>
          </label>
          <span className="track-list-actions">
            <button
              type="button"
              className="plain-button"
              aria-label={`Move ${track.title} up`}
              disabled={index === 0}
              onClick={() => onMoveTrack(track.id, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              className="plain-button"
              aria-label={`Move ${track.title} down`}
              disabled={index === tracks.length - 1}
              onClick={() => onMoveTrack(track.id, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              className="plain-button"
              aria-label={`Remove ${track.title}`}
              disabled={disabled}
              onClick={() => onRemoveTrack(track.id)}
            >
              Remove
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}
