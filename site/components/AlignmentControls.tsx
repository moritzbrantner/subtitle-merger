"use client";

import { useState } from "react";

import { describeOffset } from "../lib/track-summary";
import type { Track } from "../lib/types";
import { maxOffsetMs } from "../lib/workbench";

const nudgeMs = 100;

type OffsetInputProps = {
  title: string;
  value: number;
  onCommit: (offsetMs: number) => void;
};

/** Keeps a half-typed value such as "-" on screen instead of turning it into 0. */
function OffsetInput({ title, value, onCommit }: OffsetInputProps) {
  const [edit, setEdit] = useState<{ draft: string; before: number }>();

  return (
    <label className="shift-input">
      <input
        type="number"
        step={nudgeMs}
        min={-maxOffsetMs}
        max={maxOffsetMs}
        aria-label={`Shift ${title} in milliseconds`}
        value={edit?.draft ?? String(value)}
        onFocus={() => setEdit({ draft: String(value), before: value })}
        onChange={(event) => {
          const draft = event.currentTarget.value;
          setEdit((current) => ({ draft, before: current?.before ?? value }));
          if (draft.trim() !== "" && Number.isFinite(Number(draft))) {
            onCommit(Number(draft));
          }
        }}
        onBlur={() => setEdit(undefined)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          } else if (event.key === "Escape" && edit) {
            onCommit(edit.before);
            setEdit({ draft: String(edit.before), before: edit.before });
          }
        }}
      />
      <span>ms</span>
    </label>
  );
}

type Props = {
  tracks: Track[];
  onOffsetChange: (trackId: string, offsetMs: number) => void;
};

export function AlignmentControls({ tracks, onOffsetChange }: Props) {
  return (
    <div className="alignment-controls">
      <h3>Shift a file that is early or late</h3>
      <ul>
        {tracks.map((track) => (
          <li key={track.id}>
            <span className="shift-name">
              <strong>{track.title}</strong>
              <small>{describeOffset(track.offsetMs)}</small>
            </span>
            <span className="shift-actions">
              <button
                type="button"
                className="plain-button"
                aria-label={`Show ${track.title} 0.1 seconds earlier`}
                onClick={() => onOffsetChange(track.id, track.offsetMs - nudgeMs)}
              >
                − 0.1 s
              </button>
              <OffsetInput
                title={track.title}
                value={track.offsetMs}
                onCommit={(offsetMs) => onOffsetChange(track.id, offsetMs)}
              />
              <button
                type="button"
                className="plain-button"
                aria-label={`Show ${track.title} 0.1 seconds later`}
                onClick={() => onOffsetChange(track.id, track.offsetMs + nudgeMs)}
              >
                + 0.1 s
              </button>
              <button
                type="button"
                className="plain-button"
                aria-label={`Reset the shift of ${track.title}`}
                disabled={track.offsetMs === 0}
                onClick={() => onOffsetChange(track.id, 0)}
              >
                Reset
              </button>
            </span>
          </li>
        ))}
      </ul>
      <p className="merge-note">
        1000 ms is one second. A minus value shows the text earlier. The merged file uses this shift.
      </p>
    </div>
  );
}
