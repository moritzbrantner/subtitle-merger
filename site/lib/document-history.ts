import { defaultStyle, type SubtitleStyle } from "../shared/subtitle-style";
import type { Track } from "./types";

const MAX_HISTORY_ENTRIES = 20;
const MAX_HISTORY_BYTES = 64 * 1024 * 1024;

// Track objects, parsed cues and source bytes are immutable. Shared buffers count once.
type Snapshot = { tracks: Track[]; masterStyle: SubtitleStyle };
export type DocumentHistory = Snapshot & {
  undo: Snapshot[];
  redo: Snapshot[];
};

export function createHistory(tracks: Track[] = [], masterStyle = defaultStyle): DocumentHistory {
  return { tracks, masterStyle, undo: [], redo: [] };
}

function push(stack: Snapshot[], { tracks, masterStyle }: Snapshot) {
  const entries = [...stack, { tracks, masterStyle }].slice(-MAX_HISTORY_ENTRIES);
  const seen = new Set<Uint8Array>();
  let bytes = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    for (const track of entries[i]!.tracks) {
      const source = track.sourceBytes;
      if (source && !seen.has(source)) {
        seen.add(source);
        bytes += source.byteLength;
      }
    }
    if (bytes > MAX_HISTORY_BYTES) return entries.slice(Math.min(i + 1, entries.length - 1));
  }
  return entries;
}

export function recordTracks(
  history: DocumentHistory,
  tracks: Track[],
  masterStyle = history.masterStyle,
): DocumentHistory {
  if (
    masterStyle === history.masterStyle &&
    tracks.length === history.tracks.length &&
    tracks.every((track, i) => track === history.tracks[i])
  ) {
    return history;
  }
  return { tracks, masterStyle, undo: push(history.undo, history), redo: [] };
}

export function restoreTracks(history: DocumentHistory, direction: "undo" | "redo"): DocumentHistory {
  const snapshot = history[direction].at(-1);
  if (!snapshot) return history;
  const opposite = direction === "undo" ? "redo" : "undo";
  return {
    ...history,
    ...snapshot,
    [direction]: history[direction].slice(0, -1),
    [opposite]: push(history[opposite], history),
  };
}
