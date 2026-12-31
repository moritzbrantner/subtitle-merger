import { useMemo } from 'react'

import {
  overlapPlan,
  replacementPlan,
  shiftedLines,
  type EditableLine,
  type LineEdit,
  type ToolOptions,
} from './cue-tools'
import { NumberField } from './NumberField'
const copy = {
  en: {
    title: 'Edit cues',
    previous: 'Previous cue',
    next: 'Next cue',
    split: 'Split at playhead',
    merge: 'Merge next',
    find: 'Find text',
    replacement: 'Replace with',
    matchCase: 'Match case',
    replace: 'Replace cue',
    all: 'Replace all',
    shift: 'Shift track',
    fix: 'Fix overlaps',
    jump: 'Go to cue',
    empty: 'Some replacements would leave empty subtitles.',
    outside: 'The shift would move a cue outside the timeline.',
    hint: 'Place the playhead inside the cue. Set the text cursor or use the nearest space.',
    trim: 'Trim the earlier cue to the next start. Equal starts stay together.',
    none: 'No matches',
  },
  de: {
    title: 'Untertitel bearbeiten',
    previous: 'Vorheriger Untertitel',
    next: 'Nächster Untertitel',
    split: 'Am Abspielkopf teilen',
    merge: 'Mit nächstem verbinden',
    find: 'Text suchen',
    replacement: 'Ersetzen durch',
    matchCase: 'Groß-/Kleinschreibung',
    replace: 'Hier ersetzen',
    all: 'Alle ersetzen',
    shift: 'Spur verschieben',
    fix: 'Überlappungen kürzen',
    jump: 'Gehe zu Untertitel',
    empty: 'Es würden leere Untertitel entstehen.',
    outside: 'Verschiebung außerhalb der Zeitleiste.',
    hint: 'Abspielkopf im Untertitel platzieren. Cursor setzen oder nächstes Leerzeichen verwenden.',
    trim: 'Bis zum nächsten Start kürzen. Gleiche Startzeiten bleiben erhalten.',
    none: 'Keine Treffer',
  },
  es: {
    title: 'Editar subtítulos',
    previous: 'Subtítulo anterior',
    next: 'Subtítulo siguiente',
    split: 'Dividir aquí',
    merge: 'Unir al siguiente',
    find: 'Buscar texto',
    replacement: 'Reemplazar por',
    matchCase: 'Distinguir mayúsculas',
    replace: 'Reemplazar aquí',
    all: 'Reemplazar todo',
    shift: 'Desplazar pista',
    fix: 'Corregir solapamientos',
    jump: 'Ir al subtítulo',
    empty: 'El cambio dejaría subtítulos vacíos.',
    outside: 'El ajuste saldría de la línea de tiempo.',
    hint: 'Coloca el cabezal dentro del subtítulo y el cursor en el texto o usa el espacio más cercano.',
    trim: 'Acorta hasta el siguiente inicio. Se conservan inicios simultáneos.',
    none: 'Sin resultados',
  },
} as const
export const editLabel = (locale: keyof typeof copy) => copy[locale].title

type Props = {
  locale: keyof typeof copy
  lines: EditableLine[]
  index: number
  options: ToolOptions
  setOptions: (options: ToolOptions) => void
  limit: number
  disabled?: boolean
  canSplit: boolean
  canMerge: boolean
  onSplit: () => void
  onMerge: () => void
  go: (index: number) => void
  commit: (edits: LineEdit[]) => void
  externalSearch?: boolean
}
export function EditTools({
  locale,
  lines,
  index,
  options,
  setOptions,
  limit,
  disabled,
  canSplit,
  canMerge,
  onSplit,
  onMerge,
  go,
  commit,
  externalSearch,
}: Props) {
  const {
    title,
    previous,
    next,
    split,
    merge,
    find,
    replacement,
    matchCase,
    replace,
    all,
    shift,
    fix,
    jump,
    empty,
    outside,
    hint,
    trim,
    none,
  } = copy[locale]
  const { matches, changes } = useMemo(() => replacementPlan(lines, options), [lines, options])
  const here = changes.find((change) => change.index === index)
  const overlap = useMemo(() => overlapPlan(lines), [lines])
  const shifted = useMemo(
    () => shiftedLines(lines, options.shiftMs, limit),
    [lines, options.shiftMs, limit],
  )
  const invalid = changes.some((change) => !change.text.trim())
  function navigate(forward: boolean) {
    const target = options.query
      ? forward
        ? (matches.find((n) => n > index) ?? matches[0])
        : ([...matches].reverse().find((n) => n < index) ?? matches.at(-1))
      : (index + (forward ? 1 : -1) + lines.length) % lines.length
    if (target !== undefined) go(target)
  }
  return (
    <fieldset
      aria-label={title}
      className="subtitle-styles cue-tools"
      disabled={disabled || !lines.length}
    >
      <div className="effect-row">
        <button
          type="button"
          aria-label={previous}
          title={previous}
          onClick={() => navigate(false)}
          disabled={!!options.query && !matches.length}
        >
          ‹
        </button>
        <NumberField
          label={jump}
          min={1}
          max={lines.length}
          value={index + 1}
          onCommit={(n) => go(n - 1)}
        />{' '}
        / {lines.length}
        <button
          type="button"
          aria-label={next}
          title={next}
          onClick={() => navigate(true)}
          disabled={!!options.query && !matches.length}
        >
          ›
        </button>
        <button type="button" title={hint} disabled={!canSplit} onClick={onSplit}>
          {split}
        </button>
        <button type="button" disabled={!canMerge} onClick={onMerge}>
          {merge}
        </button>
      </div>
      <div className="effect-row">
        {!externalSearch && (
          <input
            type="search"
            data-find-cues=""
            aria-label={find}
            placeholder={find}
            value={options.query}
            onKeyDown={(e) => {
              if (e.key === 'Enter') navigate(!e.shiftKey)
            }}
            onChange={(e) => setOptions({ ...options, query: e.target.value })}
          />
        )}
        <input
          type="text"
          aria-label={replacement}
          placeholder={replacement}
          value={options.replacement}
          onChange={(e) => setOptions({ ...options, replacement: e.target.value })}
        />
        <button
          type="button"
          aria-label={matchCase}
          title={matchCase}
          aria-pressed={options.matchCase}
          onClick={() => setOptions({ ...options, matchCase: !options.matchCase })}
        >
          Aa
        </button>
        <button type="button" disabled={!here?.text.trim()} onClick={() => here && commit([here])}>
          {replace}
        </button>
        <button type="button" disabled={invalid || !changes.length} onClick={() => commit(changes)}>
          {all} ({changes.length})
        </button>
        {options.query && !matches.length && <small>{none}</small>}
        {invalid && <small role="alert">{empty}</small>}
      </div>
      <div className="effect-row">
        <NumberField
          label={shift + ' (ms)'}
          value={options.shiftMs}
          min={-86400000}
          max={86400000}
          onCommit={(n) => setOptions({ ...options, shiftMs: n })}
        />
        ms
        <button
          type="button"
          disabled={!shifted.length}
          title={shifted.length ? shift : outside}
          onClick={() => commit(shifted)}
        >
          {shift}
        </button>
        {!shifted.length && options.shiftMs !== 0 && <small>{outside}</small>}
        <button type="button" title={trim} disabled={!overlap.length} onClick={() => commit(overlap)}>
          {fix} ({overlap.length})
        </button>
      </div>
    </fieldset>
  )
}
