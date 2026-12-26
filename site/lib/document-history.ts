import type { Track } from "./types";

const MAX_HISTORY_ENTRIES = 20;
const MAX_HISTORY_BYTES = 64 * 1024 * 1024;

// Track objects, parsed cues and source bytes are immutable. Shared buffers count once.
export type DocumentHistory = {
  tracks: Track[];
  undo: Track[][];
  redo: Track[][];
};

export function createHistory(tracks: Track[] = []): DocumentHistory {
  return { tracks, undo: [], redo: [] };
}

function push(stack: Track[][], current: Track[]) {
  const entries = [...stack, current].slice(-MAX_HISTORY_ENTRIES);
  const seen = new Set<Uint8Array>();
  let bytes = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    for (const track of entries[i]!) {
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

export function recordTracks(history: DocumentHistory, tracks: Track[]): DocumentHistory {
  if (tracks.length === history.tracks.length && tracks.every((track, i) => track === history.tracks[i])) {
    return history;
  }
  return { tracks, undo: push(history.undo, history.tracks), redo: [] };
}

export function restoreTracks(history: DocumentHistory, direction: "undo" | "redo"): DocumentHistory {
  const tracks = history[direction].at(-1);
  if (!tracks) return history;
  const opposite = direction === "undo" ? "redo" : "undo";
  return {
    ...history,
    tracks,
    [direction]: history[direction].slice(0, -1),
    [opposite]: push(history[opposite], history.tracks),
  };
}
