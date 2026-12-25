import type { ReactNode } from "react";

import { DriftCorrectionPanel } from "./DriftCorrectionPanel";
import { SubtitleQualityPanel } from "./SubtitleQualityPanel";
import type { DocumentHistory } from "../lib/document-history";
import type { DriftCorrectionDraft } from "../lib/drift-view";
import type { SubtitleQualityReport, Track } from "../lib/types";
import { shiftedTime, trackOriginLabel } from "../lib/workbench";

type Props = {
  track: Track;
  tracks: Track[];
  history: DocumentHistory | undefined;
  hasCueDrafts: boolean;
  busy: string;
  driftDraft: DriftCorrectionDraft;
  quality: {
    qualityReport: SubtitleQualityReport | undefined;
    qualityError: string;
    qualityBusy: boolean;
  };
  seek: (milliseconds: number) => void;
  onSelectTrack: (trackId: string) => void;
  onRestoreDocument: (track: Track, direction: "undo" | "redo") => void;
  onDownloadSource: (track: Track) => void;
  onDownloadTrack: (track: Track, format: "srt" | "vtt") => void;
  onDriftDraftChange: (
    anchor: "first" | "second",
    field: "sourceMs" | "referenceMs",
    value: string,
  ) => void;
  onDriftClear: () => void;
  onApplyDrift: (track: Track) => void;
  children: ReactNode;
};

export function TrackDetailPanel({
  track,
  tracks,
  history,
  hasCueDrafts,
  busy,
  driftDraft,
  quality,
  seek,
  onSelectTrack,
  onRestoreDocument,
  onDownloadSource,
  onDownloadTrack,
  onDriftDraftChange,
  onDriftClear,
  onApplyDrift,
  children,
}: Props) {
  function selectQualityCue(cueIndex: number) {
    const cue = track.cues[cueIndex];
    if (!cue) {
      return;
    }
    seek(shiftedTime(cue.startMs, track.offsetMs));
  }

  return (
    <section className="detail-panel" aria-labelledby="detail-heading">
      <div className="section-heading detail-heading">
        <div>
          <p className="eyebrow">Optional · Edit a file</p>
          <h2 id="detail-heading">{track.title}</h2>
          <p className="track-meta">
            {trackOriginLabel(track)} · {track.format}
            {track.language !== "und" ? ` · ${track.language}` : ""}
            {track.forced ? " · forced" : ""}
          </p>
        </div>
        <div className="detail-actions">
          {track.sourceBytes ? (
            <>
              <button
                type="button"
                className="secondary-button"
                disabled={Boolean(busy) || hasCueDrafts || !history?.undo.length}
                title={hasCueDrafts ? "Save your edited lines first." : undefined}
                onClick={() => onRestoreDocument(track, "undo")}
              >
                Undo edit
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={Boolean(busy) || hasCueDrafts || !history?.redo.length}
                title={hasCueDrafts ? "Save your edited lines first." : undefined}
                onClick={() => onRestoreDocument(track, "redo")}
              >
                Redo edit
              </button>
              <button
                type="button"
                title="This file with your saved edits, in its own format and without the shift from step 2."
                onClick={() => onDownloadSource(track)}
              >
                Download source
              </button>
            </>
          ) : null}
          <button
            type="button"
            title="This file alone, with your saved edits and the shift from step 2."
            onClick={() => onDownloadTrack(track, "srt")}
          >
            Download as SRT
          </button>
          <button
            type="button"
            title="This file alone, with your saved edits and the shift from step 2."
            onClick={() => onDownloadTrack(track, "vtt")}
          >
            Download as WebVTT
          </button>
        </div>
      </div>

      {tracks.length > 1 ? (
        <label className="track-picker">
          <span>File to edit</span>
          <select value={track.id} onChange={(event) => onSelectTrack(event.currentTarget.value)}>
            {tracks.map((option) => (
              <option key={option.id} value={option.id}>{option.title}</option>
            ))}
          </select>
        </label>
      ) : null}

      {track.sourceBytes ? null : (
        <p className="merge-note">
          This text comes from inside the video and cannot be edited here. It can still be shifted, converted and merged.
        </p>
      )}

      {children}

      {track.sourceBytes ? (
        <details className="editing-help">
          <summary>How editing works</summary>
          <ul>
            <li>Change a time or text in the table, then press Save. Times leave out any shift set in step 2.</li>
            <li>“Split at playhead” cuts a line in two at the current preview time and at the text cursor.</li>
            <li>“Merge next” joins a line with the one after it, including edits you have not saved.</li>
            <li>In the timeline, drag a bar to move a line, or drag its ends. With the keyboard, Left and Right move by 0.1 seconds, with Shift by one second.</li>
            <li>“Undo edit” and “Redo edit” cover saved edits, not the shift or the order of files.</li>
            <li>ASS, SSA and WebVTT text shows its formatting codes, so editing does not lose them.</li>
          </ul>
        </details>
      ) : null}

      <DriftCorrectionPanel
        trackTitle={track.title}
        trackOffsetMs={track.offsetMs}
        sourceAvailable={Boolean(track.sourceBytes)}
        busy={Boolean(busy)}
        hasCueDrafts={hasCueDrafts}
        draft={driftDraft}
        onChange={onDriftDraftChange}
        onClear={onDriftClear}
        onApply={() => onApplyDrift(track)}
      />

      <SubtitleQualityPanel
        trackTitle={track.title}
        sourceAvailable={Boolean(track.sourceBytes)}
        report={quality.qualityReport}
        busy={quality.qualityBusy}
        error={quality.qualityError}
        onSelectCue={selectQualityCue}
      />
    </section>
  );
}
