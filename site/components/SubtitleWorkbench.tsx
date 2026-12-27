"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type SetStateAction,
} from "react";

import { EditTools } from "../shared/EditTools";
import { initialTools } from "../shared/cue-tools";
import { EffectFields } from "../shared/EffectFields";
import { StyleFields, styleLabels } from "../shared/StyleFields";
import {
  defaultStyle,
  resolveStyle,
  type SubtitleStyle,
  type Overrides,
} from "../shared/subtitle-style";
import { readAssPresentation } from "../shared/ass-presentation";
import { historyShortcut, type HistoryDirection } from "../shared/editor-shortcuts";
import { createHistory, recordTracks, restoreTracks } from "../lib/document-history";
import { CueTable } from "./CueTable";
import { ImportPanel } from "./ImportPanel";
import { MergePanel } from "./MergePanel";
import { PreviewPanel } from "./PreviewPanel";
import { StatusBar, type DownloadProgress } from "./StatusBar";
import { SubtitleTimeline } from "./SubtitleTimeline";
import { SupportPanel } from "./SupportPanel";
import { TrackDetailPanel } from "./TrackDetailPanel";
import { useBrowserTranscriptionSupport } from "../hooks/useBrowserTranscriptionSupport";
import { useCueEditor } from "../hooks/useCueEditor";
import { useStableCallback } from "../hooks/useStableCallback";
import { useSubtitleQuality } from "../hooks/useSubtitleQuality";
import { emptyDriftCorrectionDraft } from "../lib/drift-view";
import { exampleSubtitleFiles } from "../lib/example-files";
import {
  isSubtitleFile,
  isVideoFile,
  parsedFileNotice,
  unreadableFileNotice,
  unsupportedFileNotice,
  type ImportNotice,
} from "../lib/import-notice";
import { inferTrackTitle } from "../lib/subtitles";
import {
  downloadName,
  sourceExtension,
  sourceMimeType,
  triggerByteDownload,
  triggerDownload,
} from "../lib/track-download";
import { firstSharedMoment, inferLanguage, mergedFileName } from "../lib/track-summary";
import type { Track, VideoInspection } from "../lib/types";
import { generatedSubtitleTrack } from "../lib/browser-generation";
import {
  transcribeReferenceVideo,
  type BrowserTranscriptionProgress,
} from "../lib/browser-transcription";
import {
  inspectVideo,
  mergeTracks,
  parseSubtitle,
  type MergeFormat,
} from "../lib/wasm";
import {
  fileTrackId,
  formatByteCount,
  maxOffsetMs,
  trackEnd,
  visibleCuesAt,
} from "../lib/workbench";

function carriesFiles(event: DragEvent) {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

/** Reads the byte counts of one model file from a transcription progress message. */
function modelFileProgress({ detail }: BrowserTranscriptionProgress) {
  if (
    typeof detail !== "object" || detail === null
    || !("file" in detail) || typeof detail.file !== "string"
    || !("loaded" in detail) || typeof detail.loaded !== "number"
    || !("total" in detail) || typeof detail.total !== "number"
  ) {
    return undefined;
  }
  return { file: detail.file, loaded: detail.loaded, total: detail.total };
}

export function SubtitleWorkbench() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const inspectionAbortRef = useRef<AbortController | null>(null);
  const generationAbortRef = useRef<AbortController | null>(null);
  const [videoFile, setVideoFile] = useState<File>();
  const [videoUrl, setVideoUrl] = useState("");
  const [inspection, setInspection] = useState<VideoInspection>();
  const [history, setHistory] = useState(() => createHistory());
  const { tracks, masterStyle } = history;
  const [inspector, setInspector] = useState<"style" | "effects" | "tools">();
  const [tools, setTools] = useState(initialTools);
  const showStyle = inspector === "style";
  const [individual, setIndividual] = useState(false);
  const setTracks = useCallback((update: SetStateAction<Track[]>) => {
    setHistory(current => recordTracks(current, typeof update === "function" ? update(current.tracks) : update));
  }, []);
  const [selectedTrackId, setSelectedTrackId] = useState("");
  const [positionMs, setPositionMs] = useState(0);
  const [videoDurationMs, setVideoDurationMs] = useState(0);
  const [videoWarnings, setVideoWarnings] = useState<string[]>([]);
  const [notices, setNotices] = useState<ImportNotice[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [generatingSubtitles, setGeneratingSubtitles] = useState(false);
  const [modelDownload, setModelDownload] = useState<DownloadProgress>();
  const [exportFormat, setExportFormat] = useState<MergeFormat>("srt");
  const [lastDownload, setLastDownload] = useState<{
    name: string;
    tracks: Track[];
    format: MergeFormat;
    masterStyle: SubtitleStyle;
  }>();

  // The confirmation describes one download; any later change makes it stale.
  const downloadedName =
    lastDownload?.tracks === tracks &&
    lastDownload.masterStyle === masterStyle &&
    lastDownload.format === exportFormat
      ? lastDownload.name
      : "";

  useEffect(() => {
    return () => {
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  useEffect(() => {
    return () => {
      inspectionAbortRef.current?.abort();
      generationAbortRef.current?.abort();
    };
  }, []);

  const addDroppedFiles = useStableCallback((files: File[]) => {
    if (generatingSubtitles) {
      setError("Subtitles are being generated. Wait for that to finish or cancel it, then add files.");
      return;
    }
    const video = files.find(isVideoFile);
    if (video) {
      void loadVideo(video);
    }
    const others = files.filter((file) => !isVideoFile(file));
    if (others.length > 0) {
      void addSubtitleFiles(others);
    }
  });

  // Listening on the window also keeps a missed drop from replacing the page with the file.
  useEffect(() => {
    function handleDragOver(event: DragEvent) {
      if (carriesFiles(event)) {
        event.preventDefault();
        setDragActive(true);
      }
    }
    function handleDragLeave(event: DragEvent) {
      if (!event.relatedTarget) {
        setDragActive(false);
      }
    }
    function handleDrop(event: DragEvent) {
      if (carriesFiles(event)) {
        event.preventDefault();
        setDragActive(false);
        addDroppedFiles(Array.from(event.dataTransfer?.files ?? []));
      }
    }
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("drop", handleDrop);
    };
  }, [addDroppedFiles]);

  const {
    browserTranscriptionSupport,
    browserTranscriptionModelId,
    setBrowserTranscriptionModelId,
    selectedBrowserTranscriptionModel,
  } = useBrowserTranscriptionSupport();

  const durationMs = useMemo(
    () =>
      Math.max(
        videoDurationMs,
        inspection?.durationMs ?? 0,
        ...tracks.map(trackEnd),
        1,
      ),
    [inspection?.durationMs, tracks, videoDurationMs],
  );

  const selectedTrack = useMemo(
    () => tracks.find((track) => track.id === selectedTrackId) ?? tracks[0],
    [selectedTrackId, tracks],
  );

  const seek = useStableCallback((milliseconds: number) => {
    const bounded = Math.min(durationMs, Math.max(0, milliseconds));
    setPositionMs(bounded);
    const video = videoRef.current;
    if (!video) {
      return;
    }
    video.currentTime = bounded / 1000;
  });

  const quality = useSubtitleQuality(selectedTrack);
  const editor = useCueEditor({
    masterStyle,
    tracks,
    setTracks,
    selectedTrack,
    setSelectedTrackId,
    setBusy,
    setError,
    videoRef,
    positionMs,
    exportFormat,
    seek,
  });
  const {
    selectedCue,
    inlineCueEdit,
    cueDrafts,
    clearTrackBrowserState,
  } = editor;

  const pendingDrafts = Boolean(inlineCueEdit) || Object.keys(cueDrafts).length > 0;
  const restore = useStableCallback((direction: HistoryDirection) => {
    if (busy || pendingDrafts || !history[direction].length) return;
    const next = restoreTracks(history, direction);
    const changed = next.tracks.find(track => !tracks.includes(track));
    if (changed) setSelectedTrackId(changed.id);
    if (
      selectedCue &&
      !next.tracks.some((track) => track.id === selectedCue.trackId && track.cues[selectedCue.cueIndex])
    )
      editor.setSelectedCue(undefined);
    setHistory(next);
  });
  useEffect(() => {
    function handleHistory(event: KeyboardEvent) {
      const direction = historyShortcut(event);
      if (!direction) return;
      event.preventDefault();
      restore(direction);
    }
    window.addEventListener("keydown", handleHistory);
    return () => window.removeEventListener("keydown", handleHistory);
  }, [restore]);

  const visibleCues = useMemo(
    () => visibleCuesAt(tracks, positionMs, inlineCueEdit),
    [inlineCueEdit, positionMs, tracks],
  );

  const cueIndex =
    (selectedCue?.trackId === selectedTrack?.id ? selectedCue?.cueIndex : undefined) ??
    visibleCues.find((entry) => entry.track.id === selectedTrack?.id)?.cueIndex ??
    0;
  const styledCue = selectedTrack?.cues[cueIndex];
  const lines = useMemo(
    () =>
      selectedTrack?.cues.map((c) => ({
        startMs: c.startMs,
        endMs: c.endMs,
        text: c.rawText ?? c.text,
      })) ?? [],
    [selectedTrack],
  );
  const goToCue = useStableCallback((index: number) => {
    const cue = selectedTrack?.cues[index];
    if (!selectedTrack || !cue) return;
    editor.selectCue(selectedTrack.id, index);
    videoRef.current?.pause();
    seek(cue.startMs + selectedTrack.offsetMs);
  });
  const shortcuts = useStableCallback((event: KeyboardEvent) => {
    if (
      !selectedTrack?.sourceBytes ||
      !lines.length ||
      event.defaultPrevented ||
      event.isComposing ||
      pendingDrafts ||
      busy
    )
      return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === "f" || key === "h")) {
      event.preventDefault();
      setInspector("tools");
      requestAnimationFrame(() => {
        const field = document.querySelector<HTMLInputElement>("[data-find-cues]");
        field?.focus();
        field?.select();
      });
    } else if (event.altKey && (key === "arrowup" || key === "arrowdown")) {
      event.preventDefault();
      goToCue((cueIndex + (key === "arrowup" ? -1 : 1) + lines.length) % lines.length);
    }
  });
  useEffect(() => {
    window.addEventListener("keydown", shortcuts);
    return () => window.removeEventListener("keydown", shortcuts);
  }, [shortcuts]);
  const single = individual && !!styledCue;
  function applyStyle(patch?: Overrides) {
    if (!single) {
      setHistory((current) =>
        recordTracks(
          current,
          current.tracks,
          patch ? resolveStyle(current.masterStyle, patch) : defaultStyle,
        ),
      );
      return;
    }
    setTracks((current) =>
      current.map((track) =>
        track.id !== selectedTrack?.id
          ? track
          : {
              ...track,
              cues: track.cues.map((cue, i) =>
                i === cueIndex ? { ...cue, style: patch ? { ...cue.style, ...patch } : {} } : cue,
              ),
            },
      ),
    );
  }

  function handleVideoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (file) {
      void loadVideo(file);
    }
  }

  async function loadVideo(file: File) {
    inspectionAbortRef.current?.abort();
    const controller = new AbortController();
    inspectionAbortRef.current = controller;

    setBusy("Looking for subtitles inside the video…");
    setError("");
    setVideoWarnings([]);
    setInspection(undefined);
    setVideoFile(file);
    setVideoDurationMs(0);
    setPositionMs(0);
    const removedTrackIds = new Set(
      tracks
        .filter((track) => track.origin !== "file")
        .map((track) => track.id),
    );
    if (removedTrackIds.size > 0) {
      clearTrackBrowserState(removedTrackIds);
    }
    setHistory((current) =>
      createHistory(
        current.tracks.filter((track) => track.origin === "file"),
        current.masterStyle,
      ),
    );
    setVideoUrl(URL.createObjectURL(file));

    try {
      const result = await inspectVideo(
        file,
        ({ phase, transferred }) => {
          if (inspectionAbortRef.current === controller) {
            setBusy(`${phase}… ${formatByteCount(transferred)} read on this device`);
          }
        },
        controller.signal,
      );
      if (inspectionAbortRef.current !== controller) {
        return;
      }
      const embeddedTracks: Track[] = result.tracks.map((track) => ({
        ...track,
        enabled: true,
        offsetMs: 0,
      }));
      setInspection(result);
      setHistory((current) => {
        const files = current.tracks.filter((track) => track.origin === "file");
        return createHistory([...embeddedTracks, ...files], current.masterStyle);
      });
      setVideoWarnings([
        ...result.warnings,
        ...result.unsupported.map(
          (track) => `${track.title} (${track.codec}): ${track.reason}`,
        ),
      ]);
      if (embeddedTracks[0]) {
        setSelectedTrackId(embeddedTracks[0].id);
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") {
        return;
      }
      if (inspectionAbortRef.current === controller) {
        setError(cause instanceof Error ? cause.message : "The video could not be inspected.");
      }
    } finally {
      if (inspectionAbortRef.current === controller) {
        inspectionAbortRef.current = null;
        setBusy("");
      }
    }
  }

  function handleSubtitleChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (files.length > 0) {
      void addSubtitleFiles(files);
    }
  }

  async function addSubtitleFiles(files: File[]) {
    setBusy(`Reading ${files.length === 1 ? files[0]?.name : `${files.length} subtitle files`}…`);
    setError("");

    const imported: Track[] = [];
    let importedStyle = tracks.length ? masterStyle : undefined;
    const importNotices: ImportNotice[] = [];
    for (const file of files) {
      if (!isSubtitleFile(file)) {
        importNotices.push(unsupportedFileNotice(file.name));
        continue;
      }
      try {
        const sourceBytes = new Uint8Array(await file.arrayBuffer());
        const parsed = await parseSubtitle(file);
        const notice = parsedFileNotice(file.name, parsed);
        if (notice) {
          importNotices.push(notice);
        }
        if (parsed.cues.length === 0) {
          continue;
        }
        let cues = parsed.cues;
        if (parsed.format === "ass") {
          const presentation = readAssPresentation(new TextDecoder().decode(sourceBytes));
          importedStyle ??= presentation.master;
          cues = cues.map((cue, i) => {
            const { style, placement, effects } = presentation.cue(i, importedStyle);
            return { ...cue, style, ...(effects && { effects }), ...(placement && { placement }) };
          });
        }
        imported.push({
          id: fileTrackId(file),
          title: inferTrackTitle(file.name, videoFile?.name),
          language: inferLanguage(file.name),
          format: parsed.format,
          codec: parsed.format,
          origin: "file",
          forced: false,
          filename: file.name,
          enabled: true,
          offsetMs: 0,
          cues,
          sourceBytes,
        });
      } catch (cause) {
        importNotices.push(
          unreadableFileNotice(file.name, cause instanceof Error ? cause.message : "Unknown error"),
        );
      }
    }

    const importedIds = new Set(imported.map((track) => track.id));
    if (imported.length)
      setHistory((current) =>
        recordTracks(
          current,
          [...current.tracks.filter((track) => !importedIds.has(track.id)), ...imported],
          importedStyle ?? current.masterStyle,
        ),
      );
    clearTrackBrowserState(importedIds);
    setNotices(importNotices);
    if (!selectedTrackId && imported[0]) {
      setSelectedTrackId(imported[0].id);
    }
    // Without a video, open the preview at a moment that has text instead of at an empty 0:00.
    if (!videoFile && imported.length > 0) {
      setPositionMs(firstSharedMoment([
        ...tracks.filter((track) => track.enabled && !importedIds.has(track.id)),
        ...imported,
      ]));
    }
    setBusy("");
  }

  async function handleGenerateSubtitles() {
    if (
      !videoFile
      || browserTranscriptionSupport?.available !== true
      || !selectedBrowserTranscriptionModel
      || generatingSubtitles
    ) {
      return;
    }

    const sourceVideo = videoFile;
    const controller = new AbortController();
    generationAbortRef.current = controller;
    const modelFiles = new Map<string, DownloadProgress>();
    setGeneratingSubtitles(true);
    setBusy("Preparing the speech model…");
    setError("");

    try {
      const transcript = await transcribeReferenceVideo(
        sourceVideo,
        selectedBrowserTranscriptionModel.id,
        (progress) => {
          if (progress.message) {
            setBusy(progress.message);
          }
          const file = modelFileProgress(progress);
          if (file) {
            modelFiles.set(file.file, file);
            const files = [...modelFiles.values()];
            const loaded = files.reduce((sum, item) => sum + item.loaded, 0);
            const total = files.reduce((sum, item) => sum + item.total, 0);
            setModelDownload(loaded < total ? { loaded, total } : undefined);
          }
        },
        controller.signal,
      );
      const generated = generatedSubtitleTrack(transcript, {
        name: sourceVideo.name,
        size: sourceVideo.size,
        lastModified: sourceVideo.lastModified,
      });

      setBusy("Adding the generated subtitles…");
      const serialized = await mergeTracks([generated], "srt");
      const track: Track = {
        ...generated,
        sourceBytes: new TextEncoder().encode(serialized.content),
      };
      const generatedIds = new Set([track.id]);
      setTracks((current) => [
        ...current.filter((candidate) => candidate.id !== track.id),
        track,
      ]);
      clearTrackBrowserState(generatedIds);
      setSelectedTrackId(track.id);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Browser subtitle generation failed.",
        );
      }
    } finally {
      generationAbortRef.current = null;
      setModelDownload(undefined);
      setGeneratingSubtitles(false);
      setBusy("");
    }
  }

  function handleGenerateSubtitlesClick() {
    handleGenerateSubtitles().catch((cause: unknown) => {
      setError(
        cause instanceof Error
          ? cause.message
          : "Browser subtitle generation failed.",
      );
    });
  }

  function toggleTrack(id: string) {
    setTracks((current) =>
      current.map((track) =>
        track.id === id ? { ...track, enabled: !track.enabled } : track,
      ),
    );
  }

  function setTrackOffset(id: string, offsetMs: number) {
    if (!Number.isFinite(offsetMs)) {
      return;
    }
    const bounded = Math.max(-maxOffsetMs, Math.min(maxOffsetMs, Math.trunc(offsetMs)));
    setTracks((current) =>
      current.map((track) =>
        track.id === id && track.offsetMs !== bounded ? { ...track, offsetMs: bounded } : track,
      ),
    );
  }

  function moveTrack(id: string, direction: -1 | 1) {
    setTracks((current) => {
      const index = current.findIndex((track) => track.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) {
        return current;
      }
      const next = [...current];
      const moved = next[index];
      const displaced = next[target];
      if (!moved || !displaced) {
        return current;
      }
      next[index] = displaced;
      next[target] = moved;
      return next;
    });
  }

  function swapIncludedTracks() {
    setTracks((current) => {
      const [first, second] = current.filter((track) => track.enabled);
      if (!first || !second) {
        return current;
      }
      return current.map((track) =>
        track === first ? second : track === second ? first : track,
      );
    });
  }

  function selectTrack(id: string) {
    setSelectedTrackId(id);
    editor.setSelectedCue((current) =>
      current?.trackId === id ? current : undefined,
    );
    editor.setInlineCueEdit((current) =>
      current?.trackId === id ? current : undefined,
    );
  }

  function removeTrack(id: string) {
    setTracks((current) => current.filter((track) => track.id !== id));
    clearTrackBrowserState(new Set([id]));
    if (selectedTrackId === id) {
      setSelectedTrackId("");
    }
  }

  function downloadSourceTrack(track: Track) {
    if (!track.sourceBytes) {
      return;
    }
    const extension = sourceExtension(track.format);
    triggerByteDownload(
      track.sourceBytes,
      sourceMimeType(track.format),
      downloadName(track, extension),
    );
  }

  async function downloadTrack(track: Track, format: MergeFormat) {
    setBusy(`Converting ${track.title}…`);
    setError("");
    try {
      const result = await mergeTracks([{ ...track, enabled: true }], format, masterStyle);
      triggerDownload(result.content, result.mimeType, downloadName(track, result.extension));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The subtitle track could not be converted.");
    } finally {
      setBusy("");
    }
  }

  async function downloadMerged() {
    setBusy("Merging the files…");
    setError("");
    try {
      const result = await mergeTracks(tracks, exportFormat, masterStyle);
      const name = mergedFileName(
        tracks.filter((track) => track.enabled),
        result.extension,
      );
      triggerDownload(result.content, result.mimeType, name);
      setLastDownload({ name, tracks, format: exportFormat, masterStyle });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The subtitle tracks could not be merged.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="workbench">
      <ImportPanel
        tracks={tracks}
        videoFile={videoFile}
        busy={busy}
        dragActive={dragActive}
        notices={notices}
        videoWarnings={videoWarnings}
        generatingSubtitles={generatingSubtitles}
        browserTranscriptionSupport={browserTranscriptionSupport}
        browserTranscriptionModelId={browserTranscriptionModelId}
        selectedBrowserTranscriptionModel={selectedBrowserTranscriptionModel}
        onBrowserTranscriptionModelChange={setBrowserTranscriptionModelId}
        onVideoChange={handleVideoChange}
        onSubtitleChange={handleSubtitleChange}
        onAddExamples={() => void addSubtitleFiles(exampleSubtitleFiles())}
        onDismissNotices={() => setNotices([])}
        onGenerateSubtitles={handleGenerateSubtitlesClick}
        onToggleTrack={toggleTrack}
        onMoveTrack={moveTrack}
        onRemoveTrack={removeTrack}
      />

      {(tracks.length > 0 || history.redo.length > 0) && (
        <div className="detail-actions" role="group" aria-label="Editing history">
          {(["undo", "redo"] as const).map(direction => (
            <button type="button" className="secondary-button" key={direction}
              disabled={Boolean(busy) || pendingDrafts || !history[direction].length}
              title={pendingDrafts ? "Save your edited lines first." : direction === "undo" ? "Ctrl/⌘ Z" : "Ctrl/⌘ Shift Z"}
              onClick={() => restore(direction)}>
              {direction === "undo" ? "Undo edit" : "Redo edit"}
            </button>
          ))}
          {selectedTrack?.sourceBytes && (
            <button
              type="button"
              className="secondary-button"
              aria-pressed={inspector === "tools"}
              onClick={() => setInspector(inspector === "tools" ? undefined : "tools")}
            >
              Edit cues
            </button>
          )}
          {tracks.length > 0 && (
            <button
              type="button"
              className="secondary-button"
              aria-pressed={showStyle}
              onClick={() => setInspector(showStyle ? undefined : "style")}
            >
              {styleLabels("en").style}
            </button>
          )}
          {styledCue && (
            <button
              type="button"
              className="secondary-button"
              aria-pressed={inspector === "effects"}
              onClick={() => setInspector(inspector === "effects" ? undefined : "effects")}
            >
              Cue effects
            </button>
          )}
        </div>
      )}
      {inspector === "tools" && selectedTrack?.sourceBytes && styledCue && (
        <EditTools
          locale="en"
          lines={lines}
          index={cueIndex}
          options={tools}
          setOptions={setTools}
          disabled={Boolean(busy) || pendingDrafts}
          limit={Number.MAX_SAFE_INTEGER}
          go={goToCue}
          canSplit={
            positionMs > styledCue.startMs + selectedTrack.offsetMs &&
            positionMs < styledCue.endMs + selectedTrack.offsetMs
          }
          canMerge={cueIndex + 1 < selectedTrack.cues.length}
          onSplit={() => void editor.splitCueAtPlayhead(selectedTrack, cueIndex, styledCue)}
          onMerge={() => void editor.mergeCueWithNext(selectedTrack, cueIndex, styledCue)}
          commit={(edits) => void editor.commitLines(selectedTrack, edits)}
        />
      )}
      {inspector === "effects" && styledCue && selectedTrack && (
        <EffectFields
          key={selectedTrack.id + cueIndex}
          locale="en"
          number={cueIndex + 1}
          cue={styledCue}
          elapsed={positionMs - selectedTrack.offsetMs - styledCue.startMs}
          seek={(ms) => {
            videoRef.current?.pause();
            seek(styledCue.startMs + selectedTrack.offsetMs + ms);
          }}
          disabled={Boolean(busy) || pendingDrafts}
          change={(effects) =>
            setTracks((current) =>
              current.map((track) =>
                track.id !== selectedTrack.id
                  ? track
                  : {
                      ...track,
                      cues: track.cues.map((cue, i) => (i === cueIndex ? { ...cue, effects } : cue)),
                    },
              ),
            )
          }
        />
      )}
      {showStyle && selectedTrack && (
        <StyleFields
          locale="en"
          individual={single}
          cueNumber={styledCue ? cueIndex + 1 : undefined}
          value={single ? resolveStyle(masterStyle, styledCue.style) : masterStyle}
          overrides={styledCue?.style ?? {}}
          disabled={Boolean(busy) || pendingDrafts}
          onScope={setIndividual}
          onChange={applyStyle}
          onReset={() => applyStyle()}
        />
      )}
      <div className="video-editor-stack">
        <PreviewPanel
          masterStyle={masterStyle}
          videoRef={videoRef}
          videoUrl={videoUrl}
          inspection={inspection}
          tracks={tracks}
          positionMs={positionMs}
          exportFormat={exportFormat}
          seek={seek}
          visibleCues={visibleCues}
          selectedCue={selectedCue}
          selectedCueContext={editor.selectedCueContext}
          inlineCueEdit={inlineCueEdit}
          setInlineCueEdit={editor.setInlineCueEdit}
          busy={busy}
          onPositionChange={setPositionMs}
          onDurationChange={setVideoDurationMs}
          onSelectCue={editor.selectCue}
          onMoveCue={editor.setCuePlacement}
          onBeginInlineEdit={editor.beginInlineCueEdit}
          onCommitInlineEdit={editor.commitInlineCueEdit}
        />

        <SubtitleTimeline
          tracks={tracks}
          selectedTrackId={selectedTrack?.id}
          positionMs={positionMs}
          durationMs={durationMs}
          cueDrafts={cueDrafts}
          selectedCue={selectedCue}
          busy={busy}
          seek={seek}
          onToggleTrack={toggleTrack}
          onSelectTrack={selectTrack}
          onSelectCue={editor.selectCue}
          onCommitTiming={editor.commitTimelineCueTiming}
          onOffsetChange={setTrackOffset}
        />
      </div>

      <MergePanel
        masterStyle={masterStyle}
        tracks={tracks}
        positionMs={positionMs}
        format={exportFormat}
        unsavedEditCount={Object.keys(cueDrafts).length}
        busy={Boolean(busy)}
        downloadedName={downloadedName}
        onFormatChange={setExportFormat}
        onSwap={swapIncludedTracks}
        onDownload={() => void downloadMerged()}
      />

      {selectedTrack ? (
        <TrackDetailPanel
          track={selectedTrack}
          tracks={tracks}
          hasCueDrafts={editor.selectedTrackHasDrafts}
          busy={busy}
          driftDraft={editor.driftDraft}
          quality={quality}
          seek={seek}
          onSelectTrack={selectTrack}
          onDownloadSource={downloadSourceTrack}
          onDownloadTrack={downloadTrack}
          onDriftDraftChange={editor.setDriftDraftValue}
          onDriftClear={() => editor.setDriftDraft(emptyDriftCorrectionDraft())}
          onApplyDrift={editor.applyDriftCorrectionToTrack}
        >
          <CueTable
            track={selectedTrack}
            cueDrafts={cueDrafts}
            cueTextRefs={editor.cueTextRefs}
            busy={Boolean(busy)}
            onDraftChange={editor.setCueDraftValue}
            onSelectCue={editor.selectCue}
            onSeek={seek}
            onCaptureAnchor={editor.captureDriftAnchor}
            onSave={editor.saveCueEdit}
            onSplit={editor.splitCueAtPlayhead}
            onMergeNext={editor.mergeCueWithNext}
          />
        </TrackDetailPanel>
      ) : null}

      <SupportPanel />

      <StatusBar
        busy={busy}
        error={error}
        download={modelDownload}
        onCancel={generatingSubtitles ? () => generationAbortRef.current?.abort() : undefined}
        onDismissError={() => setError("")}
      />
    </div>
  );
}
