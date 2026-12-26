import { previewStyle, resolveStyle, type SubtitleStyle } from "../shared/subtitle-style";
import { formatShortClock, mergedFileName } from "../lib/track-summary";
import type { Track } from "../lib/types";
import type { MergeFormat } from "../lib/wasm";
import { visibleCuesAt } from "../lib/workbench";

const formats: { id: MergeFormat; name: string; use: string }[] = [
  {
    id: "srt",
    name: "SRT",
    use: "Works in almost every player and TV. Both texts are written as lines of one subtitle.",
  },
  {
    id: "ass",
    name: "ASS",
    use: "For VLC, mpv and Kodi. Each file keeps its own place on the screen.",
  },
  {
    id: "vtt",
    name: "WebVTT",
    use: "For video on web pages. Both texts are written as lines of one subtitle.",
  },
];

const formattingCode = /<\/?[a-z][^>]*>/gi;

type Props = {
  masterStyle: SubtitleStyle;
  tracks: Track[];
  positionMs: number;
  format: MergeFormat;
  unsavedEditCount: number;
  busy: boolean;
  downloadedName: string;
  onFormatChange: (format: MergeFormat) => void;
  onSwap: () => void;
  onDownload: () => void;
};

export function MergePanel({
  masterStyle,
  tracks,
  positionMs,
  format,
  unsavedEditCount,
  busy,
  downloadedName,
  onFormatChange,
  onSwap,
  onDownload,
}: Props) {
  const included = tracks.filter((track) => track.enabled);
  const lines = visibleCuesAt(tracks, positionMs, undefined);
  // The ASS exporter stacks the first file at the bottom; the text formats write it first.
  const topToBottom = format === "ass" ? [...included].reverse() : included;
  const shownLines = format === "ass" ? [...lines].reverse() : lines;
  const hasVisibleCodes = format === "ass"
    && included.some((track) => track.cues.some((cue) => cue.text.search(formattingCode) >= 0));

  return (
    <section className="merge-panel" aria-labelledby="merge-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Step 3</p>
          <h2 id="merge-heading">Choose the layout and download</h2>
        </div>
      </div>

      {tracks.length === 0 ? (
        <p className="empty-copy">Add subtitle files in step 1 to choose how the merged file looks.</p>
      ) : (
        <>
          <div className="merge-layout">
            <fieldset className="format-choice">
              <legend>File format</legend>
              {formats.map((option) => (
                <label key={option.id}>
                  <input
                    type="radio"
                    name="merge-format"
                    value={option.id}
                    checked={format === option.id}
                    onChange={() => onFormatChange(option.id)}
                  />
                  <span>
                    <strong>{option.name}</strong>
                    <small>{option.use}</small>
                  </span>
                </label>
              ))}
            </fieldset>

            <div className="result-preview">
              <h3>How it will look at {formatShortClock(positionMs)}</h3>
              <div className="result-frame">
                {shownLines.length > 0 ? (
                  shownLines.map(({ track, cue, cueIndex }) => (
                    <p
                      style={
                        format === "ass"
                          ? previewStyle(resolveStyle(masterStyle, cue.style))
                          : undefined
                      }
                      key={`${track.id}-${cueIndex}`}
                    >
                      {format === "ass" ? cue.text : cue.text.replace(formattingCode, "")}
                    </p>
                  ))
                ) : (
                  <p className="result-empty">No text at this time. Use “Next line” in step 2.</p>
                )}
              </div>
              {topToBottom.length > 1 ? (
                <div className="result-order">
                  <span>Top to bottom: {topToBottom.map((track) => track.title).join(", ")}</span>
                  {topToBottom.length === 2 ? (
                    <button type="button" className="plain-button" onClick={onSwap}>
                      Swap top and bottom
                    </button>
                  ) : (
                    <span>Change the order with the arrows in step 1.</span>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          <div className="merge-download">
            <button
              type="button"
              className="primary-button"
              disabled={busy || included.length === 0}
              onClick={onDownload}
            >
              Download merged file
            </button>
            <p role="status">
              {downloadedName
                ? `Download started: ${downloadedName}. Look in your browser’s downloads.`
                : included.length > 0
                  ? `Saves as ${mergedFileName(included, format)}`
                  : "No file is ticked in step 1, so there is nothing to merge."}
            </p>
          </div>
          {included.length === 1 ? (
            <p className="merge-note">
              Only one file is included. Add or tick a second one in step 1 to show two subtitles at once.
            </p>
          ) : null}
          {unsavedEditCount > 0 ? (
            <p className="merge-warning">
              {unsavedEditCount === 1 ? "1 edited line is" : `${unsavedEditCount} edited lines are`}
              {" not saved yet and will not be in the merged file. Press Save next to the line in “Edit a file”."}
            </p>
          ) : null}
          {hasVisibleCodes ? (
            <p className="merge-warning">
              Some lines contain formatting codes such as &lt;i&gt;. An ASS file shows them as text. Choose SRT to avoid that.
            </p>
          ) : null}
          <p className="merge-note">
            Choose ASS to keep your subtitle styles and positions. SRT and WebVTT export plain lines.
          </p>
        </>
      )}
    </section>
  );
}
