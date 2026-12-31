import { distribute, partsForText, type CueEffects, type EffectCue, type Karaoke } from './cue-effects'
import { NumberField } from './NumberField'

const copy = {
  en: {
    title: 'Cue effects',
    fadeIn: 'Fade in',
    fadeOut: 'Fade out',
    movement: 'Movement',
    from: 'From',
    to: 'To',
    start: 'Start',
    end: 'End',
    off: 'Off',
    step: 'Step',
    sweep: 'Sweep',
    color: 'Pending color',
    fit: 'Fit words',
    clear: 'Clear effects',
    line: 'Cue',
    scrub: 'Scrub cue',
    word: 'Word duration',
    hint: 'Export as ASS to keep effects.',
  },
  de: {
    title: 'Untertiteleffekte',
    fadeIn: 'Einblenden',
    fadeOut: 'Ausblenden',
    movement: 'Bewegung',
    from: 'Von',
    to: 'Bis',
    start: 'Start',
    end: 'Ende',
    off: 'Aus',
    step: 'Schritt',
    sweep: 'Verlauf',
    color: 'Wartefarbe',
    fit: 'Wörter verteilen',
    clear: 'Effekte löschen',
    line: 'Untertitel',
    scrub: 'Position im Untertitel',
    word: 'Wortdauer',
    hint: 'ASS erhält die Effekte beim Export.',
  },
  es: {
    title: 'Efectos',
    fadeIn: 'Entrada',
    fadeOut: 'Salida',
    movement: 'Movimiento',
    from: 'Desde',
    to: 'Hasta',
    start: 'Inicio',
    end: 'Fin',
    off: 'No',
    step: 'Paso',
    sweep: 'Barrido',
    color: 'Color pendiente',
    fit: 'Ajustar palabras',
    clear: 'Quitar efectos',
    line: 'Subtítulo',
    scrub: 'Recorrer subtítulo',
    word: 'Duración de palabra',
    hint: 'Exporta en ASS para conservar los efectos.',
  },
} as const
export const effectLabel = (locale: keyof typeof copy) => copy[locale].title

export function EffectFields({
  locale,
  cue,
  number,
  elapsed,
  seek,
  change,
  disabled,
}: {
  locale: keyof typeof copy
  cue: EffectCue
  number: number
  elapsed: number
  seek: (ms: number) => void
  change: (effects: CueEffects) => void
  disabled?: boolean
}) {
  const {
    title,
    fadeIn,
    fadeOut,
    movement,
    from,
    to,
    start,
    end,
    off,
    step,
    sweep,
    color,
    fit,
    clear,
    line,
    scrub,
    word,
    hint,
  } = copy[locale]
  const duration = Math.max(1, Math.round(cue.endMs - cue.startMs))
  const effects = cue.effects ?? {}
  const { move, karaoke } = effects
  const parts = karaoke ? partsForText(karaoke, cue.text, duration) : []
  const patch = (delta: CueEffects) => change({ ...effects, ...delta })
  const update = (delta: Partial<Karaoke>) => {
    if (karaoke) patch({ karaoke: { ...karaoke, parts, ...delta } })
  }
  const total = parts.reduce((sum, p) => sum + p.cs * 10, 0)
  return (
    <fieldset aria-label={title} className="subtitle-styles cue-effects" disabled={disabled}>
      <div className="effect-ruler">
        <strong>
          {line} {number}
        </strong>
        <input
          type="range"
          min={0}
          max={duration - 1}
          step={1}
          value={Math.max(0, Math.min(duration - 1, Math.round(elapsed)))}
          aria-label={scrub}
          onChange={(e) => seek(e.target.valueAsNumber)}
        />
        <output>
          {Math.max(0, Math.min(duration, Math.round(elapsed)))} / {duration} ms
        </output>
      </div>
      {(['fadeInMs', 'fadeOutMs'] as const).map((key, i) => {
        const label = i === 0 ? fadeIn : fadeOut
        return (
          <label key={key}>
            {label}
            <NumberField
              label={label + ' (ms)'}
              value={effects[key] ?? 0}
              max={duration - (i === 0 ? (effects.fadeOutMs ?? 0) : (effects.fadeInMs ?? 0))}
              onCommit={(n) => patch({ [key]: n })}
            />
            ms
          </label>
        )
      })}
      <label>
        <input
          type="checkbox"
          checked={!!move}
          onChange={(e) =>
            patch({
              move: e.target.checked
                ? {
                    from: { xPercent: 25, yPercent: 85 },
                    to: { xPercent: 75, yPercent: 85 },
                    startMs: 0,
                  }
                : undefined,
            })
          }
        />
        {movement}
      </label>
      {move && (
        <div className="effect-row">
          {(['from', 'to'] as const).map((side, i) => (
            <span key={side}>
              {i === 0 ? from : to}
              {(['xPercent', 'yPercent'] as const).map((axis, j) => {
                const label = (i === 0 ? from : to) + ' ' + (j === 0 ? 'X' : 'Y') + ' (%)'
                return (
                  <label key={axis}>
                    {j === 0 ? 'X' : 'Y'}
                    <NumberField
                      label={label}
                      value={Number(move[side][axis].toFixed(2))}
                      min={-100}
                      max={200}
                      step={0.01}
                      onCommit={(n) =>
                        patch({ move: { ...move, [side]: { ...move[side], [axis]: n } } })
                      }
                    />
                  </label>
                )
              })}
              %
            </span>
          ))}
          <label>
            {start}
            <NumberField
              label={movement + ' ' + start + ' (ms)'}
              value={move.startMs}
              max={(move.endMs ?? duration) - 1}
              onCommit={(n) => patch({ move: { ...move, startMs: n } })}
            />
          </label>
          <label>
            {end}
            <NumberField
              label={movement + ' ' + end + ' (ms)'}
              value={move.endMs ?? duration}
              min={move.startMs + 1}
              max={duration}
              onCommit={(n) => patch({ move: { ...move, endMs: n } })}
            />{' '}
            ms
          </label>
        </div>
      )}
      <label>
        Karaoke
        <select
          aria-label="Karaoke"
          value={karaoke?.mode ?? ''}
          disabled={!cue.text.trim()}
          onChange={(e) => {
            const mode = e.target.value
            patch({
              karaoke:
                mode === 'kf' || mode === 'k'
                  ? {
                      mode,
                      pending: karaoke?.pending ?? '#a9a9b5',
                      parts: karaoke ? parts : distribute(cue.text, duration),
                    }
                  : undefined,
            })
          }}
        >
          <option value="">{off}</option>
          <option value="k">{step}</option>
          <option value="kf">{sweep}</option>
        </select>
      </label>
      {karaoke && (
        <>
          <input
            type="color"
            aria-label={color}
            title={color}
            value={karaoke.pending}
            onChange={(e) => update({ pending: e.target.value })}
          />
          <button type="button" onClick={() => update({ parts: distribute(cue.text, duration) })}>
            {fit}
          </button>
          <output data-mismatch={Math.abs(total - duration) > 5}>
            {total} / {duration} ms
          </output>
          <div className="effect-words">
            {parts.map((part, i) => (
              <label key={i}>
                <span title={part.text}>{part.text.trim() || '…'}</span>
                <NumberField
                  label={word + ' ' + (i + 1) + ' (ms)'}
                  value={part.cs * 10}
                  step={10}
                  max={Math.ceil(duration / 10) * 10}
                  onCommit={(ms) =>
                    update({ parts: parts.map((p, j) => (i === j ? { ...p, cs: ms / 10 } : p)) })
                  }
                />
              </label>
            ))}
          </div>
        </>
      )}
      <button
        type="button"
        disabled={!effects.fadeInMs && !effects.fadeOutMs && !move && !karaoke}
        onClick={() => change({})}
      >
        {clear}
      </button>
      <small>{hint}</small>
    </fieldset>
  )
}
