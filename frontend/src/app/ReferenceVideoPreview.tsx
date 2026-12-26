import type { TimelineWorkbenchTransportState } from '@moritzbrantner/timeline-editor'
import type {
  TimelineTextAlignment,
  TimelineTextCue,
  TimelineTextStyle,
} from '@moritzbrantner/timeline-editor/text'
import { AudioLines, Film, Pause, Play, StepBack, StepForward } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

import type { AppMessages } from '../localization'
import { getActiveSubtitlePreviewCues, type ActiveSubtitlePreviewCue } from '../subtitle-preview'
import type { SubtitleDocument } from '../subtitle-session'
import { formatTime, stepPosition } from './cue-edit'
import type { ReferenceVideo } from './reference-video'
import { Timecode } from './Timecode'

type ReferenceVideoPreviewProps = {
  referenceVideo: ReferenceVideo
  onTransportChange: (state: TimelineWorkbenchTransportState) => void
  document: SubtitleDocument
  activeTrackId?: string
  currentTimeMs: number
  transportState: TimelineWorkbenchTransportState
  messages: AppMessages
  onCurrentTimeChange: (timeMs: number) => void
  onError: (message: string) => void
}

type RenderedVideoSize = {
  width: number
  height: number
}

const followerSeekThresholdMs = 400
const pausedSeekThresholdMs = 0.5
const startupSeekThresholdMs = 80

function getAlignmentPosition(alignment: TimelineTextAlignment): { x: number; y: number } {
  let x = 50
  if (alignment.endsWith('left')) {
    x = 8
  } else if (alignment.endsWith('right')) {
    x = 92
  }
  let y = 90
  if (alignment.startsWith('top')) {
    y = 10
  } else if (alignment.startsWith('middle')) {
    y = 50
  }

  return { x, y }
}

function getCueTextStyle(cue: TimelineTextCue, style?: TimelineTextStyle): CSSProperties {
  const outlineColor = cue.outlineColor ?? style?.outlineColor
  const shadowColor = cue.shadowColor ?? style?.shadowColor
  const shadows: string[] = []

  if (outlineColor) {
    shadows.push(
      `-1px -1px 0 ${outlineColor}`,
      `1px -1px 0 ${outlineColor}`,
      `-1px 1px 0 ${outlineColor}`,
      `1px 1px 0 ${outlineColor}`,
    )
  }
  if (shadowColor) {
    shadows.push(`2px 2px 2px ${shadowColor}`)
  }

  const fontSize = cue.fontSize ?? style?.fontSize

  return {
    backgroundColor: cue.backgroundColor ?? style?.backgroundColor,
    color: cue.color ?? style?.color,
    fontFamily: cue.fontFamily ?? style?.fontFamily,
    fontSize: fontSize ? `${fontSize}px` : undefined,
    fontStyle: (cue.italic ?? style?.italic) ? 'italic' : undefined,
    fontWeight: (cue.bold ?? style?.bold) ? 700 : undefined,
    textDecoration: (cue.underline ?? style?.underline) ? 'underline' : undefined,
    textShadow: shadows.length > 0 ? shadows.join(', ') : undefined,
  }
}

function SubtitlePreviewCue({ activeCue }: { activeCue: ActiveSubtitlePreviewCue }) {
  return (
    <div
      className="subtitle-preview-cue"
      data-testid="subtitle-preview-cue"
      data-track-id={activeCue.trackId}
      style={getCueTextStyle(activeCue.cue, activeCue.style)}
    >
      {activeCue.cue.actor && <strong>{activeCue.cue.actor}: </strong>}
      {activeCue.cue.overrideText ?? activeCue.cue.text}
    </div>
  )
}

function SubtitlePreviewOverlay({ cues }: { cues: ActiveSubtitlePreviewCue[] }) {
  const alignedGroups = new Map<TimelineTextAlignment, ActiveSubtitlePreviewCue[]>()
  const positionedCues: ActiveSubtitlePreviewCue[] = []

  for (const activeCue of cues) {
    if (Number.isFinite(activeCue.cue.positionX) || Number.isFinite(activeCue.cue.positionY)) {
      positionedCues.push(activeCue)
      continue
    }

    const group = alignedGroups.get(activeCue.alignment) ?? []
    group.push(activeCue)
    alignedGroups.set(activeCue.alignment, group)
  }

  return (
    <div className="subtitle-preview-overlay" data-testid="subtitle-preview-overlay" aria-hidden="true">
      {[...alignedGroups.entries()].map(([alignment, group]) => (
        <div key={alignment} className={`subtitle-preview-group subtitle-preview-${alignment}`}>
          {group.map((activeCue) => (
            <SubtitlePreviewCue key={activeCue.key} activeCue={activeCue} />
          ))}
        </div>
      ))}
      {positionedCues.map((activeCue) => {
        const fallback = getAlignmentPosition(activeCue.alignment)
        const x = Number.isFinite(activeCue.cue.positionX)
          ? Math.min(100, Math.max(0, activeCue.cue.positionX!))
          : fallback.x
        const y = Number.isFinite(activeCue.cue.positionY)
          ? Math.min(100, Math.max(0, activeCue.cue.positionY!))
          : fallback.y

        return (
          <div
            key={activeCue.key}
            className="subtitle-preview-group subtitle-preview-positioned"
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <SubtitlePreviewCue activeCue={activeCue} />
          </div>
        )
      })}
    </div>
  )
}

export function ReferenceVideoPreview({
  referenceVideo,
  onTransportChange,
  onCurrentTimeChange,
  document,
  activeTrackId,
  currentTimeMs,
  transportState,
  messages,
  onError,
}: ReferenceVideoPreviewProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const playbackStartedRef = useRef(false)
  const previousTimelineTimeRef = useRef(currentTimeMs)
  const previousTransportRef = useRef(transportState)
  const [renderedVideoSize, setRenderedVideoSize] = useState<RenderedVideoSize>()
  const [monitorMode, setMonitorMode] = useState('all')
  const activeSubtitleCues = useMemo(() => {
    if (monitorMode === 'off') {
      return []
    }
    const cues = getActiveSubtitlePreviewCues(document, currentTimeMs)
    return monitorMode === 'all' ? cues : cues.filter((cue) => cue.trackId === activeTrackId)
  }, [activeTrackId, currentTimeMs, document, monitorMode])

  const updateRenderedVideoSize = useCallback(() => {
    const stage = stageRef.current
    const video = videoRef.current

    if (
      !stage ||
      !video ||
      video.videoWidth <= 0 ||
      video.videoHeight <= 0 ||
      stage.clientWidth <= 0 ||
      stage.clientHeight <= 0
    ) {
      return
    }

    const scale = Math.min(stage.clientWidth / video.videoWidth, stage.clientHeight / video.videoHeight)
    setRenderedVideoSize({
      width: video.videoWidth * scale,
      height: video.videoHeight * scale,
    })
  }, [])

  useEffect(() => {
    const stage = stageRef.current
    const video = videoRef.current
    if (!stage || !video || !referenceVideo) {
      setRenderedVideoSize(undefined)
      return
    }

    const observer = new ResizeObserver(updateRenderedVideoSize)
    observer.observe(stage)
    video.addEventListener('loadedmetadata', updateRenderedVideoSize)
    updateRenderedVideoSize()

    return () => {
      observer.disconnect()
      video.removeEventListener('loadedmetadata', updateRenderedVideoSize)
    }
  }, [referenceVideo, updateRenderedVideoSize])

  useEffect(() => {
    const video = videoRef.current

    if (!video || !referenceVideo) {
      return
    }

    const nextTimeSeconds = Math.min(
      Math.max(currentTimeMs / 1_000, 0),
      referenceVideo.durationMs / 1_000,
    )
    const driftMs = Math.abs(video.currentTime - nextTimeSeconds) * 1_000
    const previousTimelineTimeMs = previousTimelineTimeRef.current
    const previousTransport = previousTransportRef.current
    const timelineDeltaMs = currentTimeMs - previousTimelineTimeMs
    const rememberSnapshot = () => {
      previousTimelineTimeRef.current = currentTimeMs
      previousTransportRef.current = transportState
    }
    const seek = () => {
      if (Number.isFinite(nextTimeSeconds)) {
        video.currentTime = nextTimeSeconds
      }
    }

    if (transportState.status !== 'playing') {
      if (!video.paused) {
        video.pause()
      }
      if (driftMs > pausedSeekThresholdMs) {
        seek()
      }
      playbackStartedRef.current = false
      rememberSnapshot()
      return
    }

    if (transportState.playbackRate < 0) {
      if (!video.paused) {
        video.pause()
      }
      seek()
      playbackStartedRef.current = false
      rememberSnapshot()
      return
    }

    video.playbackRate = transportState.playbackRate
    const playbackTransition =
      !playbackStartedRef.current ||
      previousTransport.status !== 'playing' ||
      previousTransport.playbackRate !== transportState.playbackRate ||
      timelineDeltaMs < -pausedSeekThresholdMs ||
      Math.abs(timelineDeltaMs) > followerSeekThresholdMs

    if (driftMs > startupSeekThresholdMs && (playbackTransition || driftMs > followerSeekThresholdMs)) {
      seek()
    }

    if (video.paused || !playbackStartedRef.current) {
      playbackStartedRef.current = true
      void video.play().catch(() => {
        playbackStartedRef.current = false
        onError(messages.playbackBlocked)
      })
    }

    rememberSnapshot()
  }, [currentTimeMs, messages.playbackBlocked, onError, referenceVideo, transportState])

  const audio = document.tracks.find((track) => track.id === 'reference-audio')?.items[0]?.data
  const samples = audio?.mediaType === 'audio' ? audio.waveform : undefined
  const waveform = useMemo(() => {
    if (!samples?.length) {
      return ''
    }
    return Array.from({ length: 160 }, (_, index) => {
      const first = Math.floor((index * samples.length) / 160)
      const peak = Math.max(
        ...samples.slice(first, Math.max(first + 1, Math.floor(((index + 1) * samples.length) / 160))),
      )
      const h = Math.max(1, peak * 54)
      return 'M' + (index * 4 + 2) + ' ' + (60 - h) + 'v' + 2 * h
    }).join(' ')
  }, [samples])
  const progress = Math.min(1, currentTimeMs / referenceVideo.durationMs)
  const { audioOnly, frameRate, durationMs } = referenceVideo
  const pauseAt = onCurrentTimeChange
  const step = (direction: -1 | 1) =>
    pauseAt(stepPosition(currentTimeMs, direction, durationMs, frameRate))
  const toggle = () => {
    if (transportState.status !== 'playing' && currentTimeMs >= durationMs) {
      onCurrentTimeChange(0)
    }
    onTransportChange({
      ...transportState,
      status: transportState.status === 'playing' ? 'paused' : 'playing',
    })
  }
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (event.target instanceof HTMLElement &&
          event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]'))
      ) {
        return
      }
      if (event.key === ',' || event.key === '.') {
        event.preventDefault()
        onCurrentTimeChange(
          stepPosition(currentTimeMs, event.key === ',' ? -1 : 1, durationMs, frameRate),
        )
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [currentTimeMs, durationMs, frameRate, onCurrentTimeChange])
  return (
    <section className="reference-preview" aria-labelledby="reference-preview-heading">
      <h2 id="reference-preview-heading">
        {audioOnly ? <AudioLines /> : <Film />}
        <span>{referenceVideo.filename}</span>
        <small>{frameRate ? Number(frameRate.toFixed(3)) + ' fps' : '10 ms'}</small>
        {activeTrackId && (
          <select
            aria-label={messages.monitorMode}
            value={monitorMode}
            onChange={(event) => setMonitorMode(event.currentTarget.value)}
          >
            <option value="all">{messages.monitorAll}</option>
            <option value="active">{messages.monitorTrack}</option>
            <option value="off">{messages.monitorOff}</option>
          </select>
        )}
      </h2>
      <div ref={stageRef} className="reference-video-stage" data-testid="reference-video-stage">
        <div
          className={audioOnly ? 'reference-video-frame audio-frame' : 'reference-video-frame'}
          data-testid="reference-video-frame"
          style={!audioOnly && renderedVideoSize ? renderedVideoSize : undefined}
        >
          <video
            ref={videoRef}
            className="reference-video"
            data-testid="reference-video"
            src={referenceVideo.mediaUrl}
            preload="metadata"
            playsInline
            onLoadedMetadata={updateRenderedVideoSize}
            onError={() => onError(messages.referenceVideoFailed)}
          />
          {audioOnly && (
            <div className="audio-monitor">
              {waveform ? (
                <svg viewBox="0 0 640 120" aria-hidden="true">
                  <defs>
                    <linearGradient id="progress">
                      <stop offset={progress} stopColor="#b5a9ff" />
                      <stop offset={progress} stopColor="#57597c" />
                    </linearGradient>
                  </defs>
                  <path d={waveform} stroke="url(#progress)" strokeWidth="2.6" strokeLinecap="round" />
                </svg>
              ) : (
                <AudioLines size={48} />
              )}
            </div>
          )}
          {activeSubtitleCues.length > 0 && <SubtitlePreviewOverlay cues={activeSubtitleCues} />}
        </div>
      </div>
      <div className="transport">
        <Timecode
          value={currentTimeMs}
          label={messages.mediaTime}
          error={messages.badPosition}
          min={0}
          max={durationMs}
          onCommit={pauseAt}
        />
        <button
          aria-keyshortcuts=","
          title={messages.previousFrame + ' (,)'}
          aria-label={messages.previousFrame}
          disabled={currentTimeMs <= 0}
          onClick={() => step(-1)}
        >
          <StepBack />
        </button>
        <button onClick={toggle} title={messages.playPause} aria-label={messages.playPause}>
          {transportState.status === 'playing' ? <Pause /> : <Play />}
        </button>
        <button
          aria-keyshortcuts="."
          title={messages.nextFrame + ' (.)'}
          aria-label={messages.nextFrame}
          disabled={currentTimeMs >= durationMs}
          onClick={() => step(1)}
        >
          <StepForward />
        </button>
        <input
          aria-label={messages.mediaTime}
          type="range"
          min={0}
          max={durationMs}
          step={1}
          value={Math.round(currentTimeMs)}
          onChange={(event) => pauseAt(event.target.valueAsNumber)}
        />
        <span>{formatTime(durationMs)}</span>
        <select
          aria-label={messages.speed}
          value={transportState.playbackRate}
          onChange={(event) =>
            onTransportChange({
              ...transportState,
              playbackRate: Number(
                event.target.value,
              ) as TimelineWorkbenchTransportState['playbackRate'],
            })
          }
        >
          {[-4, -2, -1, 1, 2, 4].map((rate) => (
            <option key={rate} value={rate}>
              {rate}×
            </option>
          ))}
        </select>
      </div>
    </section>
  )
}
