import {
  TimelineWorkbench,
  timelineEditorMaxPixelsPerSecond,
  type TimelineEditorExtension,
} from '@moritzbrantner/timeline-editor'
import { createTimelineAudioExtension } from '@moritzbrantner/timeline-editor/audio'
import { createTimelineTextExtension } from '@moritzbrantner/timeline-editor/text'
import { Maximize } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'

import { AppHeader } from './app/AppHeader'
import { CueStrip } from './app/CueStrip'
import { ImportMedia } from './app/ImportMedia'
import { ReferenceVideoPreview } from './app/ReferenceVideoPreview'
import { StatusMessages } from './app/StatusMessages'
import { SubtitlePanel } from './app/SubtitlePanel'
import { TrackBar } from './app/TrackBar'
import { useReferenceVideoLoader } from './app/useReferenceVideoLoader'
import { useSubtitleEditorSession } from './app/useSubtitleEditorSession'
import { Workspace } from './app/Workspace'
import { applyAppearance, getPreferredAppearance, type Appearance } from './appearance'
import { useSubtitleGeneration } from './generation/useSubtitleGeneration'
import { getMessages, getPreferredLocale, persistLocale, type Locale } from './localization'
import type { SubtitleAsset, TimelineItemData } from './subtitle-session'
import { SubtitleExportDialog } from './SubtitleExportDialog'
import { getFitTimelinePixelsPerSecond } from './timeline-viewport'
import { importCaptions } from './video-load'
import { VideoPathDialog } from './VideoPathDialog'

import './App.css'

type EditorExtension = TimelineEditorExtension<TimelineItemData>

function useTimelineViewportWidth(
  containerRef: RefObject<HTMLElement | null>,
  loaded: boolean,
): number {
  const [widthPx, setWidthPx] = useState(0)

  useEffect(() => {
    const container = containerRef.current

    if (!container) {
      return
    }

    const editor = container.querySelector<HTMLElement>("[data-slot='timeline-editor']")
    const updateWidth = () => {
      setWidthPx(editor?.clientWidth ?? 0)
    }
    const resizeObserver = new ResizeObserver(updateWidth)

    resizeObserver.observe(container)
    if (editor) {
      resizeObserver.observe(editor)
    }
    updateWidth()

    return () => resizeObserver.disconnect()
  }, [containerRef, loaded])

  return widthPx
}

function App() {
  const [locale, setLocale] = useState<Locale>(() => getPreferredLocale())
  const [appearance, setAppearance] = useState<Appearance>(() => getPreferredAppearance())
  const [generatingView, setGeneratingView] = useState(true)
  const [dragging, setDragging] = useState(false)
  const mediaInput = useRef<HTMLInputElement>(null)
  const subtitleInput = useRef<HTMLInputElement>(null)
  const [previewError, setPreviewError] = useState<string>()
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false)
  const messages = useMemo(() => getMessages(locale), [locale])
  const textExtension = useMemo<EditorExtension>(
    () => ({
      ...(createTimelineTextExtension() as unknown as EditorExtension),
      renderItem: ({ item }) =>
        item.data?.mediaType === 'text' && item.data.cues ? (
          <CueStrip duration={item.durationMs} cues={item.data.cues} color={item.color} />
        ) : (
          item.label
        ),
    }),
    [],
  )
  const audioExtension = useMemo(() => createTimelineAudioExtension() as unknown as EditorExtension, [])
  const editorSession = useSubtitleEditorSession()
  const {
    document,
    selection,
    viewport,
    clipboard,
    history,
    assets,
    transportState,
    replaceSession,
    appendAssets,
    attachReferenceAudio,
  } = editorSession

  const commitLoadedSession = useCallback(
    (referenceVideoDurationMs: number, nextAssets: SubtitleAsset[]) => {
      setPreviewError(undefined)
      setGeneratingView(!nextAssets.length)
      replaceSession(referenceVideoDurationMs, nextAssets)
    },
    [replaceSession],
  )

  const videoLoader = useReferenceVideoLoader({
    messages,
    onSessionLoaded: (referenceVideo, nextAssets) =>
      commitLoadedSession(referenceVideo.durationMs, nextAssets),
    onReferenceAudioLoaded: attachReferenceAudio,
  })

  const commitGeneratedAssets = useCallback(
    (generatedAssets: SubtitleAsset[]) => {
      const durationMs = videoLoader.referenceVideo?.durationMs

      if (durationMs !== undefined) {
        appendAssets(durationMs, generatedAssets)
        setGeneratingView(false)
      }
    },
    [appendAssets, videoLoader.referenceVideo?.durationMs],
  )

  const generation = useSubtitleGeneration({
    messages,
    video: videoLoader.selectedVideo,
    referenceVideoDurationMs: videoLoader.referenceVideo?.durationMs,
    onCompletedAssets: commitGeneratedAssets,
  })

  const editorWorkbenchRef = useRef<HTMLElement>(null)
  const editorViewportWidthPx = useTimelineViewportWidth(
    editorWorkbenchRef,
    !!videoLoader.referenceVideo,
  )
  const minPixelsPerSecond = useMemo(
    () => getFitTimelinePixelsPerSecond(document.durationMs ?? 0, editorViewportWidthPx),
    [document.durationMs, editorViewportWidthPx],
  )
  const zoom = Math.max(viewport.pixelsPerSecond, minPixelsPerSecond)
  function changeZoom(value: number) {
    if (
      Number.isFinite(value) &&
      value >= minPixelsPerSecond &&
      value <= timelineEditorMaxPixelsPerSecond
    ) {
      editorSession.workbench.onViewportChange({ ...viewport, pixelsPerSecond: value })
    }
  }
  const video = videoLoader.referenceVideo
  const canExport = document.tracks.some((track) =>
    track.items.some(
      (item) =>
        item.data?.mediaType === 'text' &&
        item.data.cues?.some((cue) => (cue.overrideText ?? cue.text).trim()),
    ),
  )
  const browse = () => mediaInput.current?.click()
  function open(source: string | File) {
    if ((canExport || generation.isGenerating) && !window.confirm(messages.replace)) {
      return
    }
    setPreviewError(undefined)
    void videoLoader.loadVideo(source)
  }
  async function importFiles(files: File[]) {
    if (!files.length) {
      return
    }
    const onlyCaptions = files.every((file) => /\.(srt|vtt|webvtt|ass|ssa)$/i.test(file.name))
    if (onlyCaptions && !video) {
      setPreviewError(messages.mediaFirst)
    } else if (onlyCaptions && video) {
      try {
        const captions = await Promise.all(
          files.map(async (file) => importCaptions(file, await file.text(), video.durationMs)),
        )
        appendAssets(video.durationMs, captions)
        setGeneratingView(false)
        setPreviewError(undefined)
      } catch (error) {
        setPreviewError(error instanceof Error ? error.message : messages.videoLoadFailed)
      }
    } else if (files.length === 1) {
      open(files[0])
    } else {
      setPreviewError(messages.oneFile)
    }
  }

  useEffect(() => {
    persistLocale(locale)
  }, [locale])
  useEffect(() => applyAppearance(appearance), [appearance])
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
        event.preventDefault()
        browse()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  const showError = videoLoader.isVideoPathDialogOpen ? undefined : videoLoader.videoPathError
  return (
    <main
      className="editor-shell"
      data-dragging={dragging}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragging(false)
        }
      }}
      onDropCapture={(event) => {
        if (!event.dataTransfer.types.includes('Files')) {
          return
        }
        event.preventDefault()
        event.stopPropagation()
        setDragging(false)
        void importFiles(Array.from(event.dataTransfer.files))
      }}
    >
      <input
        hidden
        ref={mediaInput}
        type="file"
        aria-label={messages.browse}
        accept="video/*,audio/*,.mkv,.avi,.m4a,.flac,.opus,.aiff,.mka,.m4b,.wmv,.wma,.ts"
        onChange={(event) => {
          void importFiles(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
      <input
        hidden
        multiple
        ref={subtitleInput}
        type="file"
        aria-label={messages.importText}
        accept=".srt,.vtt,.webvtt,.ass,.ssa"
        onChange={(event) => {
          void importFiles(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
      <AppHeader
        messages={messages}
        locale={locale}
        appearance={appearance}
        loaded={!!video}
        canExport={canExport}
        onBrowse={browse}
        onOpenVideo={videoLoader.openVideoDialog}
        onOpenExport={() => setIsExportDialogOpen(true)}
        onLocaleChange={setLocale}
        onAppearanceChange={setAppearance}
      />
      <div className="editor-status-region">
        <StatusMessages error={previewError || showError} warnings={videoLoader.loadWarnings} />
        {video && videoLoader.isLoadingVideo && !videoLoader.isVideoPathDialogOpen && (
          <button onClick={videoLoader.closeVideoDialog}>
            {messages.opening} {messages.cancel}
          </button>
        )}
      </div>
      {!video ? (
        <ImportMedia
          messages={messages}
          loading={videoLoader.isLoadingVideo}
          onBrowse={browse}
          onPath={videoLoader.openVideoDialog}
          onCancel={videoLoader.closeVideoDialog}
        />
      ) : (
        <Workspace
          messages={messages}
          monitor={
            <ReferenceVideoPreview
              key={video.mediaUrl}
              activeTrackId={editorSession.activeTrack?.id}
              hiddenTrackIds={editorSession.hiddenTrackIds}
              referenceVideo={video}
              document={document}
              currentTimeMs={document.currentTimeMs ?? 0}
              transportState={transportState}
              onTransportChange={editorSession.workbench.onTransportStateChange}
              onCurrentTimeChange={editorSession.setCurrentTimeMs}
              onError={setPreviewError}
              messages={messages}
            />
          }
          sidebar={
            <SubtitlePanel
              messages={messages}
              locale={locale}
              editor={editorSession}
              generation={generation}
              hasAudio={video.hasAudio !== false}
              duration={video.durationMs}
              generatingView={generatingView}
              setGeneratingView={setGeneratingView}
              onImport={() => subtitleInput.current?.click()}
            />
          }
          timeline={
            <section
              ref={editorWorkbenchRef}
              className="editor-workbench"
              aria-label={messages.timelineLabel}
              onPointerDownCapture={(event) => {
                // Locked clips ignore the pointer, so the first press on one picks its track.
                const clip =
                  event.button === 0 &&
                  event.target instanceof Element &&
                  event.target.closest('[data-slot="timeline-editor-clip"][data-locked]')
                const id = clip && clip.closest('[data-track-id]')?.getAttribute('data-track-id')
                if (id) editorSession.selectTrack(id)
              }}
            >
              {editorSession.hiddenTrackIds.length > 0 && (
                <style>
                  {editorSession.hiddenTrackIds
                    .map((id) => `.editor-workbench [data-track-id="${CSS.escape(id)}"]{opacity:.45}`)
                    .join('')}
                </style>
              )}
              <div className="timeline-strip">
                {editorSession.tracks.length ? (
                  <TrackBar messages={messages} editor={editorSession} />
                ) : (
                  <span>{messages.timelineLabel}</span>
                )}
                {!generatingView && generation.generationMessage && (
                  <div role="status" className="generation-result" title={generation.generationMessage}>
                    {generation.generationMessage}
                  </div>
                )}
                <label>
                  {messages.zoom}
                  <input
                    type="number"
                    step="any"
                    min={minPixelsPerSecond}
                    max={timelineEditorMaxPixelsPerSecond}
                    key={zoom}
                    defaultValue={Number(zoom.toFixed(4))}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.currentTarget.value = String(zoom)
                      }
                      if (event.key === 'Enter' || event.key === 'Escape') {
                        event.currentTarget.blur()
                      }
                    }}
                    onBlur={(event) => {
                      changeZoom(event.currentTarget.valueAsNumber)
                      event.currentTarget.value = String(Number(zoom.toFixed(4)))
                    }}
                  />
                  px/s
                </label>
                <button
                  title={messages.fit}
                  aria-label={messages.fit}
                  onClick={() => changeZoom(minPixelsPerSecond)}
                >
                  <Maximize size={14} />
                </button>
              </div>
              <TimelineWorkbench
                style={{ minHeight: 0 }}
                frameRate={video.frameRate}
                snapMs={10}
                document={editorSession.timelineDocument}
                selection={editorSession.timelineSelection}
                viewport={{ ...viewport, pixelsPerSecond: zoom }}
                minPixelsPerSecond={minPixelsPerSecond}
                clipboard={clipboard}
                history={history}
                assets={assets}
                extensions={[audioExtension, textExtension]}
                showAssetsPanel={false}
                showPreviewPanel={false}
                showInspectorPanel={false}
                transportState={transportState}
                onTransportStateChange={editorSession.workbench.onTransportStateChange}
                onDocumentChange={editorSession.workbench.onDocumentChange}
                onSelectionChange={editorSession.workbench.onSelectionChange}
                onViewportChange={editorSession.workbench.onViewportChange}
                onClipboardChange={editorSession.workbench.onClipboardChange}
                onHistoryChange={editorSession.workbench.onHistoryChange}
              />
            </section>
          }
        />
      )}

      <VideoPathDialog
        open={videoLoader.isVideoPathDialogOpen}
        messages={messages}
        isLoading={videoLoader.isLoadingVideo}
        error={videoLoader.videoPathError}
        onClearError={videoLoader.clearVideoPathError}
        onClose={videoLoader.closeVideoDialog}
        onLoad={open}
      />

      {isExportDialogOpen && (
        <SubtitleExportDialog
          open={isExportDialogOpen}
          document={document}
          mediaStem={videoLoader.selectedVideo?.stem ?? 'subtitles'}
          selectedTrackIds={selection.trackIds}
          locale={locale}
          onClose={() => setIsExportDialogOpen(false)}
        />
      )}
    </main>
  )
}

export default App
