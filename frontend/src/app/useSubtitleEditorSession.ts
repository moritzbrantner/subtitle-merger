import {
  applyTimelineEditorCommandWithHistory,
  createTimelineEditorHistory,
  undoTimelineEditorHistory,
  redoTimelineEditorHistory,
  type TimelineEditorClipboard,
  type TimelineEditorHistory,
  type TimelineEditorSelection,
  type TimelineEditorViewport,
  type TimelineWorkbenchTransportState,
} from '@moritzbrantner/timeline-editor'
import { useCallback, useMemo, useReducer, useEffect } from 'react'

import { historyShortcut, type HistoryDirection } from '../../../site/shared/editor-shortcuts'
import { defaultStyle, type SubtitleStyle } from '../../../site/shared/subtitle-style'
import type { ReferenceVideoAudio } from '../reference-video-audio'
import {
  attachReferenceAudio,
  buildSubtitleSession,
  createEmptySubtitleDocument,
  editSpeaker,
  syncSpeakerLabels,
  type SpeakerEdit,
  type SubtitleAsset,
  type SubtitleDocument,
  type SubtitleSession,
  type TimelineItemData,
} from '../subtitle-session'
import type { CueCommand } from './cue-edit'

type EditorHistory = TimelineEditorHistory<Record<string, unknown>, TimelineItemData>

type SubtitleEditorSessionState = {
  document: SubtitleDocument
  selection: TimelineEditorSelection
  viewport: TimelineEditorViewport
  clipboard: TimelineEditorClipboard<TimelineItemData> | undefined
  history: EditorHistory
  typingGroup?: string
  assets: SubtitleAsset[]
  transportState: TimelineWorkbenchTransportState
}

type SubtitleEditorSessionAction =
  | { type: 'replace-session'; session: SubtitleSession }
  | { type: 'merge-session'; session: SubtitleSession }
  | {
      type: 'attach-reference-audio'
      referenceVideoDurationMs: number
      referenceAudio: ReferenceVideoAudio
    }
  | { type: 'master-style'; style: SubtitleStyle }
  | { type: 'edit-track'; track: SubtitleDocument['tracks'][number] }
  | { type: 'speaker'; change: SpeakerEdit }
  | { type: 'edit'; command: CueCommand; typingGroup?: string }
  | { type: 'restore'; direction: HistoryDirection }
  | { type: 'set-current-time'; currentTimeMs: number }
  | { type: 'document-changed'; document: SubtitleDocument }
  | { type: 'selection-changed'; selection: TimelineEditorSelection }
  | { type: 'viewport-changed'; viewport: TimelineEditorViewport }
  | {
      type: 'clipboard-changed'
      clipboard: TimelineEditorClipboard<TimelineItemData> | undefined
    }
  | { type: 'history-changed'; history: EditorHistory }
  | { type: 'transport-changed'; transportState: TimelineWorkbenchTransportState }

const defaultTransportState: TimelineWorkbenchTransportState = {
  status: 'paused',
  playbackRate: 1,
  loop: false,
}

function boundedHistory(history: EditorHistory): EditorHistory {
  if (history.undoStack.length <= 200) {
    return history
  }
  return { ...history, undoStack: history.undoStack.slice(-200) } as EditorHistory
}

function createEditorHistory(): EditorHistory {
  return createTimelineEditorHistory() as EditorHistory
}

export function createSubtitleEditorSessionInitialState(): SubtitleEditorSessionState {
  return {
    document: createEmptySubtitleDocument(),
    selection: { itemIds: [], trackIds: [] },
    viewport: { pixelsPerSecond: 80 },
    clipboard: undefined,
    history: createEditorHistory(),
    assets: [],
    transportState: defaultTransportState,
  }
}

function recordEdit(
  state: SubtitleEditorSessionState,
  document: SubtitleDocument,
  label: string,
  selection = state.selection,
): SubtitleEditorSessionState {
  if (state.document === document) return state
  const transaction = {
    id: crypto.randomUUID(),
    label,
    before: state.document,
    after: document,
    selectionBefore: state.selection,
    selectionAfter: selection,
  }
  return {
    ...state,
    document,
    selection,
    typingGroup: undefined,
    history: boundedHistory({
      ...state.history,
      undoStack: [...state.history.undoStack, transaction],
      redoStack: [],
    } as EditorHistory),
  }
}

function restoreDocument(current: SubtitleDocument, incoming: SubtitleDocument) {
  const next = syncSpeakerLabels(current, incoming)
  const audio = current.tracks.find((track) => track.id === 'reference-audio')
  if (audio && !next.tracks.some((track) => track.id === audio.id)) {
    return { ...next, tracks: [audio, ...next.tracks] }
  }
  return next
}

export function reduceSubtitleEditorSession(
  state: SubtitleEditorSessionState,
  action: SubtitleEditorSessionAction,
): SubtitleEditorSessionState {
  switch (action.type) {
    case 'replace-session':
      return {
        ...state,
        assets: action.session.assets,
        document: action.session.document,
        selection: action.session.selection,
        viewport: { pixelsPerSecond: 80 },
        clipboard: undefined,
        typingGroup: undefined,
        history: createEditorHistory(),
        transportState: defaultTransportState,
      }
    case 'restore': {
      const result =
        action.direction === 'undo'
          ? undoTimelineEditorHistory(state.history)
          : redoTimelineEditorHistory(state.history)
      if (!result.document) return state
      return {
        ...state,
        document: restoreDocument(state.document, result.document),
        selection: result.selection ?? state.selection,
        history: result.history,
        typingGroup: undefined,
      }
    }
    case 'master-style':
      return recordEdit(state, { ...state.document, masterStyle: action.style }, 'Master style')
    case 'edit-track': {
      const current = state.document.tracks.find((track) => track.id === action.track.id)
      if (!current || current === action.track || current.locked) return state
      const tracks = state.document.tracks.map((track) => (track === current ? action.track : track))
      return recordEdit(
        state,
        syncSpeakerLabels(state.document, { ...state.document, tracks }),
        'Edit cues',
      )
    }
    case 'speaker':
      return recordEdit(state, editSpeaker(state.document, action.change), 'Edit speaker')
    case 'edit': {
      const result = applyTimelineEditorCommandWithHistory(
        state.document,
        state.selection,
        state.history,
        action.command,
      )
      if (!result.changed) return state
      // Extend the current typing transaction even though every key updates the monitor.
      const last = state.history.undoStack.at(-1)
      const document = syncSpeakerLabels(state.document, result.document)
      const history =
        action.typingGroup && action.typingGroup === state.typingGroup && last
          ? ({
              ...state.history,
              undoStack: [
                ...state.history.undoStack.slice(0, -1),
                { ...last, after: document, selectionAfter: result.selection },
              ],
              redoStack: [],
            } as EditorHistory)
          : result.history
      return {
        ...state,
        document,
        selection: result.selection,
        typingGroup: action.typingGroup,
        history: boundedHistory(history),
      }
    }
    case 'merge-session': {
      const { session } = action
      if (!state.document.tracks.length && !state.document.currentTimeMs) {
        return {
          ...recordEdit(state, session.document, 'Add subtitles', session.selection),
          assets: session.assets,
        }
      }
      const document = {
        ...state.document,
        masterStyle: state.document.masterStyle ?? session.document.masterStyle,
        durationMs: Math.max(state.document.durationMs ?? 0, session.document.durationMs ?? 0),
        tracks: [...state.document.tracks, ...session.document.tracks],
      }
      return {
        ...recordEdit(state, document, 'Add subtitles', session.selection),
        assets: [...state.assets, ...session.assets],
      }
    }
    case 'attach-reference-audio':
      return {
        ...state,
        document: attachReferenceAudio(
          state.document,
          action.referenceVideoDurationMs,
          action.referenceAudio,
        ),
      }
    case 'set-current-time':
      return {
        ...state,
        document: { ...state.document, currentTimeMs: action.currentTimeMs },
        transportState: { ...state.transportState, status: 'paused' },
      }
    case 'document-changed':
      return { ...state, document: restoreDocument(state.document, action.document) }
    case 'selection-changed':
      return { ...state, selection: action.selection }
    case 'viewport-changed':
      return { ...state, viewport: action.viewport }
    case 'clipboard-changed':
      return { ...state, clipboard: action.clipboard }
    case 'history-changed':
      return { ...state, history: boundedHistory(action.history), typingGroup: undefined }
    case 'transport-changed':
      return { ...state, transportState: action.transportState }
  }
}

export function useSubtitleEditorSession() {
  const [state, dispatch] = useReducer(
    reduceSubtitleEditorSession,
    undefined,
    createSubtitleEditorSessionInitialState,
  )
  const edit = useCallback(
    (command: CueCommand, typingGroup?: string) => dispatch({ type: 'edit', command, typingGroup }),
    [],
  )

  useEffect(() => {
    function handleHistory(event: KeyboardEvent) {
      const direction = historyShortcut(event)
      if (!direction) return
      event.preventDefault()
      // The workbench also binds these keys. Handle each gesture only once.
      event.stopPropagation()
      dispatch({ type: 'restore', direction })
    }
    window.addEventListener('keydown', handleHistory, true)
    return () => window.removeEventListener('keydown', handleHistory, true)
  }, [])

  const replaceSession = useCallback((referenceVideoDurationMs: number, assets: SubtitleAsset[]) => {
    dispatch({
      type: 'replace-session',
      session: buildSubtitleSession(referenceVideoDurationMs, assets),
    })
  }, [])

  const appendAssets = useCallback(
    (referenceVideoDurationMs: number, assets: SubtitleAsset[]) => {
      dispatch({
        type: 'merge-session',
        session: buildSubtitleSession(
          referenceVideoDurationMs,
          assets,
          undefined,
          state.document.masterStyle ??
            (state.document.tracks.some((track) => track.kind === 'text') ? defaultStyle : undefined),
        ),
      })
    },
    [state.document.masterStyle, state.document.tracks],
  )

  const attachReferenceAudioToSession = useCallback(
    (referenceVideoDurationMs: number, referenceAudio: ReferenceVideoAudio) => {
      dispatch({
        type: 'attach-reference-audio',
        referenceVideoDurationMs,
        referenceAudio,
      })
    },
    [],
  )

  const setCurrentTimeMs = useCallback((currentTimeMs: number) => {
    dispatch({ type: 'set-current-time', currentTimeMs })
  }, [])

  const workbench = useMemo(
    () => ({
      onDocumentChange: (document: SubtitleDocument) =>
        dispatch({ type: 'document-changed', document }),
      onSelectionChange: (selection: TimelineEditorSelection) =>
        dispatch({ type: 'selection-changed', selection }),
      onViewportChange: (viewport: TimelineEditorViewport) =>
        dispatch({ type: 'viewport-changed', viewport }),
      onClipboardChange: (clipboard: TimelineEditorClipboard<TimelineItemData> | undefined) =>
        dispatch({ type: 'clipboard-changed', clipboard }),
      onHistoryChange: (history: EditorHistory) => dispatch({ type: 'history-changed', history }),
      onTransportStateChange: (transportState: TimelineWorkbenchTransportState) =>
        dispatch({ type: 'transport-changed', transportState }),
    }),
    [],
  )

  const tracks = useMemo(
    () =>
      state.document.tracks.filter((track) =>
        track.items.some((item) => item.data?.mediaType === 'text'),
      ),
    [state.document.tracks],
  )
  const activeTrack = tracks.find((track) => state.selection.trackIds?.includes(track.id)) ?? tracks[0]
  return {
    ...state,
    tracks,
    activeTrack,
    edit,
    setMasterStyle: (style: SubtitleStyle) => dispatch({ type: 'master-style', style }),
    editTrack: (track: SubtitleDocument['tracks'][number]) => dispatch({ type: 'edit-track', track }),
    changeSpeaker: (change: SpeakerEdit) => dispatch({ type: 'speaker', change }),
    replaceSession,
    appendAssets,
    attachReferenceAudio: attachReferenceAudioToSession,
    setCurrentTimeMs,
    workbench,
  }
}
