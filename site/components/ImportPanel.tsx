import { useSyncExternalStore, type ChangeEvent } from "react";

import { TrackList } from "./TrackList";
import type {
  BrowserTranscriptionModel,
  BrowserTranscriptionSupport,
} from "../lib/browser-transcription";
import type { ImportNotice } from "../lib/import-notice";
import type { Track } from "../lib/types";
import {
  browserGenerationDescription,
  browserGenerationTitle,
  modelDownloadSize,
} from "../lib/workbench";

const videoAccept = ".mp4,.m4v,.mov,.mkv,.webm,video/*";
const subtitleAccept = ".srt,.vtt,.ass,.ssa,text/vtt,application/x-subrip,text/plain";

const subscribeToNothing = () => () => undefined;

/** False in the prerendered page, where a click or chosen file would be lost. */
function useInteractive() {
  return useSyncExternalStore(subscribeToNothing, () => true, () => false);
}

type Props = {
  tracks: Track[];
  videoFile: File | undefined;
  busy: string;
  dragActive: boolean;
  notices: ImportNotice[];
  videoWarnings: string[];
  generatingSubtitles: boolean;
  browserTranscriptionSupport: BrowserTranscriptionSupport | undefined;
  browserTranscriptionModelId: string;
  selectedBrowserTranscriptionModel: BrowserTranscriptionModel | undefined;
  onBrowserTranscriptionModelChange: (modelId: string) => void;
  onVideoChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onSubtitleChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onAddExamples: () => void;
  onDismissNotices: () => void;
  onGenerateSubtitles: () => void;
  onToggleTrack: (trackId: string) => void;
  onMoveTrack: (trackId: string, direction: -1 | 1) => void;
  onRemoveTrack: (trackId: string) => void;
};

export function ImportPanel({
  tracks,
  videoFile,
  busy,
  dragActive,
  notices,
  videoWarnings,
  generatingSubtitles,
  browserTranscriptionSupport,
  browserTranscriptionModelId,
  selectedBrowserTranscriptionModel,
  onBrowserTranscriptionModelChange,
  onVideoChange,
  onSubtitleChange,
  onAddExamples,
  onDismissNotices,
  onGenerateSubtitles,
  onToggleTrack,
  onMoveTrack,
  onRemoveTrack,
}: Props) {
  const interactive = useInteractive();
  const downloadSize = selectedBrowserTranscriptionModel
    ? modelDownloadSize(selectedBrowserTranscriptionModel.id)
    : undefined;

  return (
    <section className="import-panel" aria-labelledby="import-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Step 1</p>
          <h2 id="import-heading">Add subtitle files</h2>
        </div>
        <p className="privacy-note">Files stay on this device. Nothing is uploaded.</p>
      </div>

      <label className={`file-target subtitle-target${dragActive ? " is-dragging" : ""}`}>
        <span className="file-target-button" aria-hidden="true">Choose files</span>
        <strong>{dragActive ? "Drop the files to add them" : "or drop subtitle files here"}</strong>
        <span className="file-target-hint">
          SRT, WebVTT, ASS or SSA. You can pick several at once.
        </span>
        <input
          type="file"
          aria-label="Subtitle files"
          accept={subtitleAccept}
          multiple
          disabled={!interactive || generatingSubtitles}
          onChange={onSubtitleChange}
        />
      </label>
      {tracks.length === 0 ? (
        <p className="example-line">
          No files at hand?{" "}
          <button
            type="button"
            className="plain-button"
            disabled={!interactive || Boolean(busy)}
            onClick={onAddExamples}
          >
            Try two example files
          </button>
        </p>
      ) : null}

      <div role="alert">
        {notices.length > 0 ? (
          <div className="import-notices">
            <ul>
              {notices.map((notice, index) => (
                <li key={`${notice.text}-${index}`} className={`is-${notice.tone}`}>
                  <p>{notice.text}</p>
                  {notice.details.length > 0 ? (
                    <details>
                      <summary>Details</summary>
                      <ul>
                        {notice.details.map((detail, detailIndex) => (
                          <li key={`${detail}-${detailIndex}`}>{detail}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
            <button type="button" className="plain-button" onClick={onDismissNotices}>Dismiss</button>
          </div>
        ) : null}
      </div>

      {tracks.length > 0 ? (
        <TrackList
          tracks={tracks}
          disabled={Boolean(busy)}
          onToggleTrack={onToggleTrack}
          onMoveTrack={onMoveTrack}
          onRemoveTrack={onRemoveTrack}
        />
      ) : null}

      <h3 className="optional-heading">Optional: use a video</h3>
      <div className="input-grid">
        <label className="file-target">
          <span className="file-target-label">Reference video</span>
          <strong>{videoFile?.name ?? "Choose or drop a video"}</strong>
          <span className="file-target-hint">
            Shows the subtitles over the picture and adds text subtitles stored inside an MP4, MOV, MKV or WebM file.
          </span>
          <input
            type="file"
            aria-label="Reference video"
            accept={videoAccept}
            disabled={!interactive || generatingSubtitles}
            onChange={onVideoChange}
          />
        </label>

        <div className="browser-generation-panel">
          {browserTranscriptionSupport?.available === false ? (
            <div className="browser-model-control">
              <span className="file-target-label">Generate subtitles from speech</span>
              <strong>Not available in this browser</strong>
              <span className="browser-model-description">
                {browserGenerationDescription(browserTranscriptionSupport, undefined)}
              </span>
            </div>
          ) : (
            <>
              <label className="browser-model-control" htmlFor="browser-whisper-model">
                <span className="file-target-label">Whisper model</span>
                <select
                  id="browser-whisper-model"
                  value={browserTranscriptionModelId}
                  disabled={generatingSubtitles || !browserTranscriptionSupport}
                  onChange={(event) => onBrowserTranscriptionModelChange(event.target.value)}
                >
                  {browserTranscriptionSupport ? (
                    browserTranscriptionSupport.models.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.label}
                      </option>
                    ))
                  ) : (
                    <option value="">Checking models…</option>
                  )}
                </select>
                <span className="browser-model-description">
                  {browserGenerationDescription(
                    browserTranscriptionSupport,
                    selectedBrowserTranscriptionModel,
                  )}
                </span>
              </label>

              <button
                type="button"
                className="browser-generate-target"
                disabled={
                  !videoFile
                  || Boolean(busy)
                  || generatingSubtitles
                  || !selectedBrowserTranscriptionModel
                }
                onClick={onGenerateSubtitles}
              >
                <span className="file-target-label">Generate subtitles from speech</span>
                <strong>
                  {browserGenerationTitle(
                    browserTranscriptionSupport,
                    selectedBrowserTranscriptionModel,
                  )}
                </strong>
                <span>
                  {videoFile ? "" : "Choose a video first. "}
                  {downloadSize ? `Downloads about ${downloadSize} the first time. ` : ""}
                  The video’s sound never leaves this device.
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {videoWarnings.length > 0 ? (
        <details className="warnings">
          <summary>Notes about this video ({videoWarnings.length})</summary>
          <ul>
            {videoWarnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>{warning}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
