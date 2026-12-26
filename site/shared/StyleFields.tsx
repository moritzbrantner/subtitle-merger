import {
  defaultStyle,
  alignments,
  cleanFont,
  rgbHex,
  type Overrides,
  type SubtitleStyle,
} from './subtitle-style'

const labels = {
  en: {
    style: 'Subtitle style',
    scope: 'Apply to',
    master: 'Master style',
    cue: 'Cue',
    size: 'Font size',
    font: 'Font',
    color: 'Text color',
    outline: 'Outline color',
    width: 'Outline width',
    bold: 'Bold',
    italic: 'Italic',
    underline: 'Underline',
    alignment: 'Alignment',
    reset: 'Reset style',
    inherit: 'Use master style',
    hint: 'Export as ASS to keep styling.',
    positions: [
      'Bottom left',
      'Bottom center',
      'Bottom right',
      'Middle left',
      'Center',
      'Middle right',
      'Top left',
      'Top center',
      'Top right',
    ],
  },
  de: {
    style: 'Untertitelstil',
    scope: 'Anwenden auf',
    master: 'Grundstil',
    cue: 'Untertitel',
    size: 'Schriftgröße',
    font: 'Schriftart',
    color: 'Textfarbe',
    outline: 'Konturfarbe',
    width: 'Konturstärke',
    bold: 'Fett',
    italic: 'Kursiv',
    underline: 'Unterstrichen',
    alignment: 'Ausrichtung',
    reset: 'Stil zurücksetzen',
    inherit: 'Grundstil übernehmen',
    hint: 'ASS erhält die Formatierung beim Export.',
    positions: [
      'Unten links',
      'Unten mittig',
      'Unten rechts',
      'Mitte links',
      'Mitte',
      'Mitte rechts',
      'Oben links',
      'Oben mittig',
      'Oben rechts',
    ],
  },
  es: {
    style: 'Estilo de subtítulos',
    scope: 'Aplicar a',
    master: 'Estilo general',
    cue: 'Subtítulo',
    size: 'Tamaño',
    font: 'Fuente',
    color: 'Color de texto',
    outline: 'Color del borde',
    width: 'Grosor del borde',
    bold: 'Negrita',
    italic: 'Cursiva',
    underline: 'Subrayado',
    alignment: 'Alineación',
    reset: 'Restablecer estilo',
    inherit: 'Usar estilo general',
    hint: 'Exporta en ASS para conservar el estilo.',
    positions: [
      'Abajo izquierda',
      'Abajo centro',
      'Abajo derecha',
      'Centro izquierda',
      'Centro',
      'Centro derecha',
      'Arriba izquierda',
      'Arriba centro',
      'Arriba derecha',
    ],
  },
}

export function styleLabels(locale: keyof typeof labels) {
  return labels[locale]
}

type Props = {
  locale: keyof typeof labels
  value: SubtitleStyle
  overrides: Overrides
  cueNumber?: number | undefined
  individual: boolean
  onScope: (individual: boolean) => void
  onChange: (patch: Overrides) => void
  onReset: () => void
  disabled?: boolean
}

export function StyleFields({
  locale,
  value,
  overrides,
  cueNumber,
  individual,
  onScope,
  onChange,
  onReset,
  disabled,
}: Props) {
  const t = labels[locale]
  const custom = (key: keyof SubtitleStyle) => individual && overrides[key] !== undefined
  const fonts = [
    'Arial',
    'Verdana',
    'Georgia',
    'Times New Roman',
    'Courier New',
    'DejaVu Sans',
    'Noto Sans',
  ]
  if (!fonts.includes(value.fontFamily)) fonts.unshift(value.fontFamily)
  return (
    <fieldset className="subtitle-styles" aria-label={t.style} disabled={disabled}>
      <select
        aria-label={t.scope}
        value={individual ? 'cue' : 'master'}
        onChange={(e) => onScope(e.target.value === 'cue')}
      >
        <option value="master">{t.master}</option>
        <option value="cue" disabled={!cueNumber}>
          {t.cue} {cueNumber}
        </option>
      </select>
      <select
        aria-label={t.font}
        title={t.font}
        value={value.fontFamily}
        data-custom={custom('fontFamily')}
        onChange={(e) => onChange({ fontFamily: cleanFont(e.target.value) })}
      >
        {fonts.map((font) => (
          <option key={font}>{font}</option>
        ))}
      </select>
      {(['fontSize', 'outlineWidth'] as const).map((key) => {
        const label = key === 'fontSize' ? t.size : t.width
        return (
          <label key={key} data-custom={custom(key)}>
            {label}
            <input
              type="number"
              key={value[key]}
              min={key === 'fontSize' ? 1 : 0}
              max={key === 'fontSize' ? 500 : 30}
              step={key === 'fontSize' ? 1 : 0.5}
              defaultValue={value[key]}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.value = String(value[key])
                if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
              }}
              onBlur={(e) => {
                const field = e.currentTarget
                if (!field.value || !field.validity.valid) field.value = String(value[key])
                else if (field.valueAsNumber !== value[key]) onChange({ [key]: field.valueAsNumber })
              }}
            />
          </label>
        )
      })}
      {(['color', 'outlineColor'] as const).map((key) => (
        <input
          key={key}
          type="color"
          data-live-edit=""
          aria-label={key === 'color' ? t.color : t.outline}
          title={key === 'color' ? t.color : t.outline}
          data-custom={custom(key)}
          value={rgbHex(value[key])}
          onChange={(e) => onChange({ [key]: e.target.value })}
        />
      ))}
      {(['bold', 'italic', 'underline'] as const).map((key) => (
        <button
          key={key}
          className={key}
          type="button"
          aria-pressed={value[key]}
          data-custom={custom(key)}
          title={t[key]}
          aria-label={t[key]}
          onClick={() => onChange({ [key]: !value[key] })}
        >
          {key[0]?.toUpperCase()}
        </button>
      ))}
      <select
        aria-label={t.alignment}
        title={t.alignment}
        data-custom={custom('alignment')}
        value={value.alignment}
        onChange={(e) => onChange({ alignment: alignments[e.target.selectedIndex]! })}
      >
        {alignments.map((position, i) => (
          <option value={position} key={position}>
            {t.positions[i]}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="reset-style"
        disabled={
          individual
            ? !Object.keys(overrides).length
            : (Object.keys(defaultStyle) as (keyof SubtitleStyle)[]).every(
                (key) => value[key] === defaultStyle[key],
              )
        }
        onClick={onReset}
      >
        {individual ? t.inherit : t.reset}
      </button>
      <small>{t.hint}</small>
    </fieldset>
  )
}
