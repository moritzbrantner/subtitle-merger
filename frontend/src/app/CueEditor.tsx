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
  Scissors,
  Trash2,
  Type,
  Users,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { initialTools, repeatedRuns } from '../../../site/shared/cue-tools'
import { EditTools, editLabel } from '../../../site/shared/EditTools'
import { EffectFields, effectLabel } from '../../../site/shared/EffectFields'
import { StyleFields, styleLabels } from '../../../site/shared/StyleFields'
import { defaultStyle, resolveStyle, type SubtitleStyle } from '../../../site/shared/subtitle-style'
import type { AppMessages, Locale } from '../localization'
import { speakerIndex, type SpeakerEdit, type SubtitleDocument } from '../subtitle-session'
import { clearCueStyle, cueOverrides } from '../subtitle-style'
import {
  changeLines,
  splitLine,
  joinLines,
  cueCommand,
  type CueCommand,
  type CueItem,
  type CueRowRef,
} from './cue-edit'
import { RepeatNotice } from './RepeatNotice'
import { SpeakerField } from './SpeakerField'
import { Timecode } from './Timecode'

type EditorProps = {
  messages: AppMessages
  track: SubtitleDocument['tracks'][number]
  time: number
  duration: number
  changeSpeaker: (change: SpeakerEdit) => void
  edit: (command: CueCommand, typingGroup?: string) => void
  seek: (time: number) => void
}

type Row = { item: CueItem; index: number; cue: TimelineTextCue }

function CueRow({
  row,
  track,
  showSpeakers,
  repeated,
  speakerColor,
  changeSpeaker,
  position,
  onEditing,
  onCursor,
  onSelect,
  time,
  duration,
  edit,
  seek,
  messages,
}: EditorProps & {
  showSpeakers: boolean
  repeated: boolean
  speakerColor?: string
  row: Row
  position: number
  onCursor: (offset: number) => void
  onEditing: (key?: string) => void
  onSelect: () => void
}) {
  const { item, index, cue } = row
  const start = item.startMs + cue.startMs
  const end = item.startMs + cue.endMs
  const typingGroup = useRef<string | undefined>(undefined)
  const update = (patch: Partial<TimelineTextCue>, group?: string) =>
    edit(cueCommand(item, index, { ...cue, ...patch }), group)
  const text = cue.overrideText ?? cue.text
  const mark = Math.round(time)
  const setStart = (ms: number) => update({ startMs: ms - item.startMs })
  const setEnd = (ms: number) => update({ endMs: ms - item.startMs })
  return (
    <article
      data-number={position}
      data-repeated={repeated || undefined}
      className="cue"
      onFocusCapture={onSelect}
      aria-current={time >= start && time < end}
    >
      <button
        className="cue-number"
        title={messages.seek}
        aria-label={messages.seek}
        onClick={() => seek(start)}
      >
        <Play size={12} />
        {position}
      </button>
      <button
        className="cue-mark"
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
        className="cue-mark"
        title={messages.markOut}
        aria-label={messages.markOut}
        disabled={mark <= start || mark > duration}
        onClick={() => setEnd(mark)}
      >
        <PanelRightClose />
      </button>
      {showSpeakers && (
        <label className="cue-speaker" title={cue.actor || messages.speaker}>
          <span className="voice-dot" style={{ backgroundColor: speakerColor }} />
          <SpeakerField
            name={cue.actor ?? ''}
            label={messages.speaker}
            list="track-speakers"
            disabled={!!(track.locked || item.locked)}
            onCommit={(name) =>
              changeSpeaker({ trackId: track.id, name, target: { itemId: item.id, index } })
            }
          />
        </label>
      )}
      <div className="cue-copy" data-text={text}>
        <textarea
          data-live-edit=""
          rows={1}
          aria-label={messages.cueText}
          placeholder={messages.cueText}
          value={text}
          onFocus={() => {
            typingGroup.current = crypto.randomUUID()
            onEditing(item.id + '-' + index)
            if (time < start || time >= end) {
              seek(start)
            }
          }}
          onSelect={(e) => onCursor(e.currentTarget.selectionStart)}
          onBlur={(e) => {
            onCursor(e.currentTarget.selectionStart)
            onEditing()
          }}
          onChange={(event) =>
            update({ text: event.target.value, overrideText: undefined }, typingGroup.current)
          }
        />
      </div>
      <button
        className="delete-cue"
        aria-label={messages.deleteCue}
        title={messages.deleteCue}
        onClick={() => edit(cueCommand(item, index))}
      >
        <Trash2 size={15} />
      </button>
    </article>
  )
}

const pageSize = 40

const voiceColors = ['#8672e7', '#25a493', '#db9146', '#508eda', '#cd6895', '#859e43']

export function CueEditor({
  track,
  children,
  locale,
  masterStyle = defaultStyle,
  setMasterStyle,
  editTrack,
  ignoredRepeats,
  ignoreRepeat,
  ...props
}: EditorProps & {
  children: ReactNode
  locale: Locale
  masterStyle?: SubtitleStyle
  ignoredRepeats: string[]
  ignoreRepeat: (key: string) => void
  editTrack: (track: EditorProps['track']) => void
  removeLines: (rows: CueRowRef[]) => void
  setMasterStyle: (style: SubtitleStyle) => void
}) {
  const [inspector, setInspector] = useState<'style' | 'effects' | 'speakers' | 'tools'>()
  const showStyle = inspector === 'style'
  const showSpeakers = inspector === 'speakers'
  const [individual, setIndividual] = useState(false)
  const { messages, time, duration, edit, seek } = props

  const orderedRows = useMemo(
    () =>
      track.items
        .flatMap((item) => {
          if (item.data?.mediaType !== 'text') return []
          return (item.data.cues ?? []).map((cue, index) => ({ cue, item, index }))
        })
        .sort((a, b) => a.item.startMs + a.cue.startMs - b.item.startMs - b.cue.startMs)
        .map((row, i) => ({ ...row, position: i + 1 })),
    [track.items],
  )
  const lines = useMemo(
    () =>
      orderedRows.map(({ item, cue }) => ({
        startMs: item.startMs + cue.startMs,
        endMs: item.startMs + cue.endMs,
        text: cue.overrideText ?? cue.text,
        minMs: item.startMs,
      })),
    [orderedRows],
  )
  const repeats = useMemo(
    () => repeatedRuns(lines).filter((run) => !ignoredRepeats.includes(run.key)),
    [lines, ignoredRepeats],
  )
  const repeat = repeats[0]
  const speakers = useMemo(() => speakerIndex(orderedRows.map((row) => row.cue)), [orderedRows])
  const speakerColors = useMemo(
    () =>
      new Map(Array.from(speakers.keys(), (actor, i) => [actor, voiceColors[i % voiceColors.length]])),
    [speakers],
  )
  const hasSpeakers = showSpeakers || speakers.size > 0
  const [tools, setTools] = useState(initialTools)
  const search = tools.query
  const setSearch = (query: string) => setTools((old) => ({ ...old, query }))
  const cursor = useRef<{ cue: TimelineTextCue; offset: number } | undefined>(undefined)
  const find = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<string>()
  const [focusedCue, setFocusedCue] = useState<string>()
  const [page, setPage] = useState(0)
  const [follow, setFollow] = useState(true)
  const list = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => {
    const query = tools.matchCase ? search : search.toLowerCase()
    const matches = (value: string) => (tools.matchCase ? value : value.toLowerCase()).includes(query)
    if (!query) return orderedRows
    return orderedRows.filter(
      ({ cue, item, index }) =>
        editing === item.id + '-' + index ||
        (cue.actor && matches(cue.actor)) ||
        matches(cue.overrideText ?? cue.text),
    )
  }, [orderedRows, search, editing, tools.matchCase])
  const activeIndex =
    follow && !search
      ? rows.findLastIndex(({ cue, item, index }) =>
          editing ? editing === item.id + '-' + index : time >= item.startMs + cue.startMs,
        )
      : -1
  const selected =
    rows.find(
      ({ item, index, cue }) =>
        focusedCue === item.id + '-' + index &&
        time >= item.startMs + cue.startMs &&
        time < item.startMs + cue.endMs,
    ) ??
    rows.findLast(
      ({ item, cue }) => item.startMs + cue.startMs <= time && time < item.startMs + cue.endMs,
    ) ??
    rows.findLast(({ item, cue }) => item.startMs + cue.startMs <= time) ??
    rows[0]
  const overrides =
    selected?.item.data?.mediaType === 'text' ? cueOverrides(selected.item.data, selected.cue) : {}
  const single = individual && !!selected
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
  const selectedIndex = (selected?.position ?? 1) - 1
  const next = orderedRows[selectedIndex + 1]
  function go(index: number) {
    const target = orderedRows[index]
    if (!target) return
    if (!rows.includes(target)) setSearch('')
    setFocusedCue(target.item.id + '-' + target.index)
    setPage(Math.floor(Math.max(0, rows.indexOf(target)) / pageSize))
    seek(target.item.startMs + target.cue.startMs)
    requestAnimationFrame(() =>
      list.current
        ?.querySelector('[data-number="' + target.position + '"]')
        ?.scrollIntoView({ block: 'nearest' }),
    )
  }
  function split() {
    if (!selected) return
    editTrack(
      splitLine(
        track,
        selected,
        time,
        cursor.current?.cue === selected.cue ? cursor.current.offset : undefined,
      ),
    )
  }
  function merge() {
    if (selected) editTrack(joinLines(track, selected, next))
  }
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        !(event.ctrlKey || event.metaKey || event.altKey) ||
        document.querySelector('[role=dialog],dialog[open]')
      )
        return
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        if (key === 'f' || key === 'h') {
          event.preventDefault()
          if (key === 'h') setInspector('tools')
          find.current?.focus()
          find.current?.select()
        } else if (key === 'enter' && event.target instanceof HTMLTextAreaElement) {
          event.preventDefault()
          if (event.shiftKey) merge()
          else split()
        }
      } else if (event.altKey && (key === 'arrowdown' || key === 'arrowup') && rows.length) {
        event.preventDefault()
        go(
          rows[(rows.indexOf(selected!) + (key === 'arrowdown' ? 1 : -1) + rows.length) % rows.length]!
            .position - 1,
        )
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })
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
      <div className="cue-toolbar">
        {children}
        <div className="cue-actions">
          <label className="search">
            <Search size={16} />
            <input
              ref={find}
              type="search"
              onKeyDown={(event) => {
                if (event.key === 'Enter' && rows.length) {
                  const row =
                    rows[
                      (rows.indexOf(selected!) + (event.shiftKey ? -1 : 1) + rows.length) % rows.length
                    ]!
                  go(row.position - 1)
                }
                if (event.key === 'Escape') setSearch('')
              }}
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
            title={editLabel(locale) + ' (Ctrl+H)'}
            aria-label={editLabel(locale)}
            aria-pressed={inspector === 'tools'}
            onClick={() => setInspector(inspector === 'tools' ? undefined : 'tools')}
          >
            <Scissors />
          </button>
          <button
            aria-pressed={showStyle}
            aria-label={styleLabels(locale).style}
            title={styleLabels(locale).style}
            onClick={() => {
              setInspector(showStyle ? undefined : 'style')
            }}
          >
            <Type />
          </button>
          <button
            aria-pressed={inspector === 'effects'}
            disabled={!selected}
            title={effectLabel(locale)}
            aria-label={effectLabel(locale)}
            onClick={() => setInspector(inspector === 'effects' ? undefined : 'effects')}
          >
            <i>ƒx</i>
          </button>
          <button
            aria-pressed={showSpeakers}
            title={messages.speakerIndex}
            aria-label={messages.speakerIndex}
            onClick={() => {
              setInspector(showSpeakers ? undefined : 'speakers')
            }}
          >
            <Users />
            <span className="index-label">{messages.speakerIndex}</span>
            {speakers.size || null}
          </button>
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
      </div>
      {inspector === 'tools' && (
        <EditTools
          locale={locale}
          lines={lines}
          externalSearch
          index={selectedIndex}
          options={tools}
          setOptions={setTools}
          go={go}
          disabled={!!track.locked || orderedRows.some((row) => row.item.locked)}
          limit={duration}
          canSplit={
            !!selected &&
            time > selected.item.startMs + selected.cue.startMs &&
            time < selected.item.startMs + selected.cue.endMs
          }
          canMerge={!!selected && !!next && selected.item === next.item}
          onSplit={split}
          onMerge={merge}
          commit={(edits) => editTrack(changeLines(track, orderedRows, edits))}
        />
      )}
      {inspector === 'effects' && selected && (
        <EffectFields
          key={selected.item.id + '-' + selected.index}
          locale={locale}
          cue={{ ...selected.cue, text: selected.cue.overrideText ?? selected.cue.text }}
          number={selected.position}
          elapsed={time - selected.item.startMs - selected.cue.startMs}
          seek={(ms) => seek(selected.item.startMs + selected.cue.startMs + ms)}
          disabled={!!(track.locked || selected.item.locked)}
          change={(effects) => {
            const next = { ...selected.cue, effects }
            edit(cueCommand(selected.item, selected.index, next))
          }}
        />
      )}
      {showStyle && (
        <StyleFields
          locale={locale}
          individual={single}
          cueNumber={selected?.position}
          value={single ? resolveStyle(masterStyle, overrides) : masterStyle}
          overrides={overrides}
          onScope={setIndividual}
          onChange={(patch) => {
            if (single) edit(cueCommand(selected.item, selected.index, { ...selected.cue, ...patch }))
            else setMasterStyle(resolveStyle(masterStyle, patch))
          }}
          onReset={() => {
            if (single) edit(cueCommand(selected.item, selected.index, clearCueStyle(selected.cue)))
            else setMasterStyle(defaultStyle)
          }}
        />
      )}
      <datalist id="track-speakers">
        {Array.from(speakers.keys(), (actor) => (
          <option value={actor} key={actor} />
        ))}
      </datalist>
      {showSpeakers && (
        <section className="speaker-index" aria-label={messages.speakerIndex}>
          <strong>{messages.speakerIndex}</strong>
          <p>{messages.speakerHint}</p>
          {Array.from(speakers, ([actor, count]) => (
            <div key={actor}>
              <span className="voice-dot" style={{ backgroundColor: speakerColors.get(actor) }} />
              <SpeakerField
                label={messages.renameSpeaker + ' ' + actor}
                name={actor}
                disabled={!!track.locked}
                onCommit={(name) => props.changeSpeaker({ trackId: track.id, name, target: { actor } })}
              />
              <span>× {count}</span>
            </div>
          ))}
        </section>
      )}
      {repeat && (
        <RepeatNotice
          messages={messages}
          run={repeat}
          text={lines
            .slice(repeat.index, repeat.index + repeat.period)
            .map((line) => line.text)
            .join(' / ')}
          remaining={repeats.length}
          disabled={!!track.locked || orderedRows.some((row) => row.item.locked)}
          onShow={() => go(repeat.index)}
          onKeepFirst={() => {
            const end = repeat.index + repeat.length
            props.removeLines(orderedRows.slice(repeat.index + repeat.period, end))
          }}
          onIgnore={() => ignoreRepeat(repeat.key)}
        />
      )}
      <div className="cue-grid" data-speakers={hasSpeakers} data-hours={duration >= 3_600_000}>
        <div className="cue-columns" aria-hidden="true">
          <span>#</span>
          <span>{messages.startTime}</span>
          <span>{messages.endTime}</span>
          {hasSpeakers && <span className="speaker-column">{messages.speaker}</span>}
          <span className="text-column">{messages.cueText}</span>
        </div>
        <div ref={list} className="cue-list" key={currentPage}>
          {!rows.length && <p>{search ? messages.noMatches : messages.addCue}</p>}
          {rows.slice(offset, offset + pageSize).map((row) => (
            <CueRow
              key={row.item.id + '-' + row.index}
              row={row}
              track={track}
              showSpeakers={hasSpeakers}
              repeated={repeats.some(
                ({ index, period, length }) =>
                  row.position > index + period && row.position <= index + length,
              )}
              speakerColor={speakerColors.get(row.cue.actor?.trim() ?? '')}
              position={row.position}
              onEditing={setEditing}
              onCursor={(offset) => {
                cursor.current = { cue: row.cue, offset }
              }}
              onSelect={() => setFocusedCue(row.item.id + '-' + row.index)}
              {...props}
            />
          ))}
        </div>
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
