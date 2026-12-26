import type { TimelineTextCue } from '@moritzbrantner/timeline-editor/text'
import {
  LocateFixed,
  PanelLeftClose,
  PanelRightClose,
  ChevronLeft,
  ChevronRight,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { AppMessages } from '../localization'
import type { SubtitleDocument } from '../subtitle-session'
import { cueCommand, type CueCommand, type CueItem } from './cue-edit'
import { Timecode } from './Timecode'

type EditorProps = {
  messages: AppMessages
  track: SubtitleDocument['tracks'][number]
  time: number
  duration: number
  edit: (command: CueCommand) => void
  seek: (time: number) => void
}

type Row = { item: CueItem; index: number; cue: TimelineTextCue }

function CueRow({
  row,
  position,
  onEditing,
  time,
  duration,
  edit,
  seek,
  messages,
}: Omit<EditorProps, 'track'> & {
  row: Row
  position: number
  onEditing: (key?: string) => void
}) {
  const { item, index, cue } = row
  const start = item.startMs + cue.startMs
  const end = item.startMs + cue.endMs
  const update = (patch: Partial<TimelineTextCue>) =>
    edit(cueCommand(item, index, { ...cue, ...patch }))
  const mark = Math.round(time)
  const setStart = (ms: number) => update({ startMs: ms - item.startMs })
  const setEnd = (ms: number) => update({ endMs: ms - item.startMs })
  return (
    <article className="cue" aria-current={time >= start && time < end}>
      <div className="cue-tools">
        <button title={messages.seek} aria-label={messages.seek} onClick={() => seek(start)}>
          <Play size={12} />
          {position}
        </button>
        <button
          title={messages.markIn}
          aria-label={messages.markIn}
          disabled={mark < item.startMs || mark >= end}
          onClick={() => setStart(mark)}
        >
          <PanelLeftClose />
        </button>
        <Timecode
          label={messages.startTime}
          value={start}
          min={item.startMs}
          max={end - 1}
          error={messages.badTime}
          onCommit={(ms) => {
            setStart(ms)
            seek(ms)
          }}
        />
        <Timecode
          label={messages.endTime}
          value={end}
          min={start + 1}
          max={duration}
          error={messages.badTime}
          onCommit={(ms) => {
            setEnd(ms)
            seek(ms)
          }}
        />
        <button
          title={messages.markOut}
          aria-label={messages.markOut}
          disabled={mark <= start || mark > duration}
          onClick={() => setEnd(mark)}
        >
          <PanelRightClose />
        </button>
        <button
          className="delete-cue"
          aria-label={messages.deleteCue}
          title={messages.deleteCue}
          onClick={() => edit(cueCommand(item, index))}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <textarea
        rows={2}
        aria-label={messages.cueText}
        placeholder={messages.cueText}
        value={cue.overrideText ?? cue.text}
        onFocus={() => {
          onEditing(item.id + '-' + index)
          if (time < start || time >= end) {
            seek(start)
          }
        }}
        onBlur={() => onEditing()}
        onChange={(event) => update({ text: event.target.value, overrideText: undefined })}
      />
    </article>
  )
}

const pageSize = 40

export function CueEditor({ track, ...props }: EditorProps) {
  const { messages, time, duration, edit, seek } = props
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<string>()
  const [page, setPage] = useState(0)
  const [follow, setFollow] = useState(true)
  const list = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => {
    const query = search.trim().toLowerCase()
    return track.items
      .flatMap((item) => {
        if (item.data?.mediaType !== 'text') {
          return []
        }
        return (item.data.cues ?? []).map((cue, index) => ({ cue, item, index }))
      })
      .sort((a, b) => a.item.startMs + a.cue.startMs - b.item.startMs - b.cue.startMs)
      .filter(
        ({ cue, item, index }) =>
          !query ||
          editing === item.id + '-' + index ||
          (cue.overrideText ?? cue.text).toLowerCase().includes(query),
      )
  }, [track.items, search, editing])
  const activeIndex =
    follow && !search
      ? rows.findLastIndex(({ cue, item, index }) =>
          editing ? editing === item.id + '-' + index : time >= item.startMs + cue.startMs,
        )
      : -1
  const currentPage =
    activeIndex >= 0
      ? Math.floor(activeIndex / pageSize)
      : Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1))
  const offset = currentPage * pageSize
  useEffect(() => {
    const container = list.current
    if (!container || activeIndex < 0 || container.contains(document.activeElement)) {
      return
    }
    const row = container.children[activeIndex - offset]
    if (!(row instanceof HTMLElement)) {
      return
    }
    const bounds = container.getBoundingClientRect()
    const cueBounds = row.getBoundingClientRect()
    if (cueBounds.top < bounds.top || cueBounds.bottom > bounds.bottom) {
      container.scrollTop += cueBounds.top - bounds.top
    }
  }, [activeIndex, offset])
  const item =
    track.items.findLast((entry) => entry.data?.mediaType === 'text' && entry.startMs <= time) ??
    track.items.find((entry) => entry.data?.mediaType === 'text')
  function add() {
    if (item?.data?.mediaType !== 'text') {
      return
    }
    const startMs = Math.max(0, Math.min(Math.round(time), duration - 1) - item.startMs)
    const cues = item.data.cues ?? []
    const cue = { startMs, endMs: Math.min(startMs + 2000, duration - item.startMs), text: '' }
    edit(cueCommand(item, cues.length, cue))
    setSearch('')
    const index = track.items.reduce((sum, entry) => {
      if (entry.data?.mediaType !== 'text') {
        return sum
      }
      return (
        sum +
        (entry.data.cues ?? []).filter((c) => entry.startMs + c.startMs <= item.startMs + startMs)
          .length
      )
    }, 0)
    setPage(Math.floor(index / pageSize))
    seek(startMs + item.startMs)
    requestAnimationFrame(() => {
      const field = list.current?.querySelectorAll('textarea')[index % pageSize]
      field?.focus()
    })
  }
  return (
    <>
      <div className="cue-actions">
        <label className="search">
          <Search size={16} />
          <input
            type="search"
            aria-label={messages.find}
            value={search}
            placeholder={messages.find}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
          />
        </label>
        <button
          aria-pressed={follow}
          title={messages.follow}
          aria-label={messages.follow}
          onClick={() => {
            setPage(currentPage)
            setFollow(!follow)
          }}
        >
          <LocateFixed />
        </button>
        <button className="secondary" onClick={add} disabled={!item || item.locked || track.locked}>
          <Plus size={16} />
          {messages.addCue}
        </button>
      </div>
      <div ref={list} className="cue-list" key={currentPage}>
        {!rows.length && <p>{search ? messages.noMatches : messages.addCue}</p>}
        {rows.slice(offset, offset + pageSize).map((row, i) => (
          <CueRow
            key={row.item.id + '-' + row.index}
            row={row}
            position={offset + i + 1}
            onEditing={setEditing}
            {...props}
          />
        ))}
      </div>
      {rows.length > pageSize && (
        <div className="pagination">
          <button
            disabled={!currentPage}
            aria-label={messages.previous}
            onClick={() => {
              setFollow(false)
              setPage(currentPage - 1)
            }}
          >
            <ChevronLeft />
          </button>
          {offset + 1}–{Math.min(rows.length, offset + pageSize)} / {rows.length}
          <button
            disabled={offset + pageSize >= rows.length}
            aria-label={messages.next}
            onClick={() => {
              setFollow(false)
              setPage(currentPage + 1)
            }}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </>
  )
}
