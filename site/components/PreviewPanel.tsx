import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";

import { effectFrame } from "../shared/cue-effects";
import { SubtitleSelectionBar } from "./SubtitleSelectionBar";
import { VideoSubtitleCue } from "./VideoSubtitleCue";
import type { CuePlacement } from "../lib/editor-interaction";
import { formatClock } from "../lib/subtitles";
import { adjacentLine, type ExportFormat } from "../lib/track-summary";
import { resolveStyle, type SubtitleStyle } from "../shared/subtitle-style";
import type { Cue, Track, VideoInspection } from "../lib/types";
import {
  cueDraftKey,
  selectionMatches,
  stackedCuePlacement,
  type CueSelection,
  type InlineCueEdit,
  type VisibleCue,
} from "../lib/workbench";

type Props = {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoUrl: string;
  inspection: VideoInspection | undefined;
  masterStyle: SubtitleStyle;
  tracks: Track[];
  positionMs: number;
  exportFormat: ExportFormat;
  seek: (milliseconds: number) => void;
  visibleCues: VisibleCue[];
  selectedCue: CueSelection | undefined;
  selectedCueContext:
    | (VisibleCue & { placement: CuePlacement })
    | undefined;
  inlineCueEdit: InlineCueEdit | undefined;
  setInlineCueEdit: Dispatch<SetStateAction<InlineCueEdit | undefined>>;
  busy: string;
  onPositionChange: (milliseconds: number) => void;
  onDurationChange: (milliseconds: number) => void;
  onSelectCue: (trackId: string, cueIndex: number) => void;
  onMoveCue: (trackId: string, cueIndex: number, placement: CuePlacement) => void;
  onBeginInlineEdit: (track: Track, cueIndex: number, cue: Cue) => void;
  onCommitInlineEdit: () => Promise<void>;
};

export function PreviewPanel({
  videoRef,
  videoUrl,
  inspection,
  masterStyle,
  tracks,
  positionMs,
  exportFormat,
  seek,
  visibleCues,
  selectedCue,
  selectedCueContext,
  inlineCueEdit,
  setInlineCueEdit,
  busy,
  onPositionChange,
  onDurationChange,
  onSelectCue,
  onMoveCue,
  onBeginInlineEdit,
  onCommitInlineEdit,
}: Props) {
  // The media timeupdate event alone is too coarse for karaoke sweeps.
  const [playing, setPlaying] = useState(false);
  const [frameTime, setFrameTime] = useState<number>();
  const animated = visibleCues.some(({ cue }) => cue.effects);
  useEffect(() => {
    if (!playing || !animated || !videoUrl) return;
    let frame = 0;
    function tick() {
      const video = videoRef.current;
      if (!video || video.paused) return;
      setFrameTime(video.currentTime * 1000);
      frame = requestAnimationFrame(tick);
    }
    tick();
    return () => cancelAnimationFrame(frame);
  }, [playing, animated, videoUrl, videoRef]);
  const [unplayableUrl, setUnplayableUrl] = useState("");
  const referenceTrack = tracks.find((track) => track.enabled) ?? tracks[0];
  const previousLine = referenceTrack && adjacentLine(referenceTrack, positionMs, -1);
  const nextLine = referenceTrack && adjacentLine(referenceTrack, positionMs, 1);

  return (
    <section className="preview-panel" aria-labelledby="preview-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Step 2</p>
          <h2 id="preview-heading">Check that the texts line up</h2>
        </div>
        {inspection ? (
          <p className="container-label">
            {inspection.container} · {inspection.durationMs ? formatClock(inspection.durationMs) : "duration from browser"}
          </p>
        ) : null}
      </div>

      <div className={`video-stage${videoUrl ? "" : tracks.length > 0 ? " is-mock" : " is-empty"}`}>
        {videoUrl || tracks.length > 0 ? (
          <>
            {videoUrl ? (
              <video
                ref={videoRef}
                src={videoUrl}
                controls
                onError={() => setUnplayableUrl(videoUrl)}
                playsInline
                onPlay={() => setPlaying(true)}
                onPause={() => {
                  setPlaying(false);
                  setFrameTime(undefined);
                }}
                onTimeUpdate={(event) => onPositionChange(event.currentTarget.currentTime * 1000)}
                onLoadedMetadata={(event) => {
                  if (Number.isFinite(event.currentTarget.duration)) {
                    onDurationChange(event.currentTarget.duration * 1000);
                  }
                }}
              />
            ) : null}
            {!videoUrl && visibleCues.length === 0 ? (
              <p className="stage-hint">No text at this time.</p>
            ) : null}
            {visibleCues.length > 0 ? (
              <div className="subtitle-overlay" aria-live="off">
                {visibleCues.map(({ track, cue, cueIndex }) => {
                  const key = cueDraftKey(track.id, cueIndex);
                  const elapsed =
                    (playing && animated ? (frameTime ?? positionMs) : positionMs) -
                    track.offsetMs -
                    cue.startMs;
                  const duration = cue.endMs - cue.startMs;
                  const { point, opacity } = effectFrame(cue.effects, elapsed, duration);
                  const editing = selectionMatches(inlineCueEdit, track.id, cueIndex);
                  return (
                    <VideoSubtitleCue
                      key={key}
                      trackId={track.id}
                      trackTitle={track.title}
                      cueIndex={cueIndex}
                      text={cue.text}
                      elapsed={elapsed}
                      duration={duration}
                      opacity={opacity}
                      karaoke={cue.effects?.karaoke}
                      moving={!!point}
                      style={resolveStyle(masterStyle, cue.style)}
                      placement={
                        point ??
                        cue.placement ??
                        stackedCuePlacement(
                          tracks,
                          visibleCues,
                          exportFormat,
                          track.id,
                          cue,
                          cueIndex,
                          cue.style?.alignment ?? masterStyle.alignment,
                        )
                      }
                      selected={selectionMatches(selectedCue, track.id, cueIndex)}
                      editable={Boolean(track.sourceBytes)}
                      editing={editing}
                      editText={editing ? inlineCueEdit?.rawText ?? "" : ""}
                      busy={Boolean(busy)}
                      onSelect={() => onSelectCue(track.id, cueIndex)}
                      onMove={(placement) => onMoveCue(track.id, cueIndex, placement)}
                      onBeginTextEdit={() => onBeginInlineEdit(track, cueIndex, cue)}
                      onEditTextChange={(rawText) =>
                        setInlineCueEdit((current) =>
                          current && selectionMatches(current, track.id, cueIndex)
                            ? { ...current, rawText }
                            : current,
                        )
                      }
                      onCommitTextEdit={onCommitInlineEdit}
                      onCancelTextEdit={() => setInlineCueEdit(undefined)}
                    />
                  );
                })}
              </div>
            ) : null}
          </>
        ) : (
          <div className="empty-stage">
            <p>Nothing to check yet</p>
            <span>Add subtitle files in step 1. You do not need a video.</span>
          </div>
        )}
      </div>
      {unplayableUrl && unplayableUrl === videoUrl ? (
        <p className="error-line">
          This browser cannot play the video, so the picture stays black. You can still merge subtitles, or try an MP4 (H.264) or WebM version.
        </p>
      ) : null}
      {referenceTrack ? (
        <div className="line-steps">
          <button
            type="button"
            className="plain-button"
            disabled={previousLine === undefined}
            onClick={() => previousLine !== undefined && seek(previousLine)}
          >
            Previous line
          </button>
          <span className="time-readout">{formatClock(positionMs)}</span>
          <button
            type="button"
            className="plain-button"
            disabled={nextLine === undefined}
            onClick={() => nextLine !== undefined && seek(nextLine)}
          >
            Next line
          </button>
        </div>
      ) : null}
      {selectedCueContext ? (
        <SubtitleSelectionBar
          trackTitle={selectedCueContext.track.title}
          cueIndex={selectedCueContext.cueIndex}
          placement={selectedCueContext.placement}
          editable={Boolean(selectedCueContext.track.sourceBytes)}
          busy={Boolean(busy)}
          onPlacementChange={(placement) =>
            onMoveCue(
              selectedCueContext.track.id,
              selectedCueContext.cueIndex,
              placement,
            )
          }
          onEditText={() =>
            onBeginInlineEdit(
              selectedCueContext.track,
              selectedCueContext.cueIndex,
              selectedCueContext.cue,
            )
          }
        />
      ) : null}
    </section>
  );
}
