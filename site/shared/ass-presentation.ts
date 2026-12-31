import { readEffects } from './cue-effects'
import {
  alignments,
  defaultStyle,
  resolveStyle,
  type Overrides,
  type SubtitleStyle,
} from './subtitle-style'

function color(value?: string) {
  const match = value?.trim().match(/^&?H([0-9a-f]{1,8})&?$/i)
  if (!match) return
  const bgr = match[1]!.padStart(6, '0').slice(-6)
  return ('#' + bgr.slice(4) + bgr.slice(2, 4) + bgr.slice(0, 2)).toLowerCase()
}

function readStyle(fields: Map<string, string>): Overrides {
  const style: Overrides = {}
  const face = fields.get('fontname')
  if (face) style.fontFamily = face
  const size = Number(fields.get('fontsize'))
  if (Number.isFinite(size) && size > 0) style.fontSize = size
  const width = Number(fields.get('outline'))
  if (Number.isFinite(width) && width >= 0) style.outlineWidth = width
  const fill = color(fields.get('primarycolour'))
  const border = color(fields.get('outlinecolour'))
  if (fill) style.color = fill
  if (border) style.outlineColor = border
  for (const key of ['bold', 'italic', 'underline'] as const) {
    if (fields.has(key)) style[key] = Number(fields.get(key)) !== 0
  }
  const alignment = alignments[Number(fields.get('alignment')) - 1]
  if (alignment) style.alignment = alignment
  return style
}

function dialogue(text: string, name: string, width: number, height: number) {
  const fields = new Map<string, string>()
  let placement
  for (const [block] of text.matchAll(/\{[^}]*\}/g)) {
    for (const [, tag, value] of block.matchAll(/\\(bord|an|fn|fs|1?c|3c|b|i|u|pos)([^\\}]*)/g)) {
      if (!value) continue
      if (tag === 'pos') {
        const match = value.match(/^\(([\d.]+),\s*([\d.]+)\)/)
        if (match && width > 0 && height > 0)
          placement = {
            xPercent: (Number(match[1]) * 100) / width,
            yPercent: (Number(match[2]) * 100) / height,
          }
        continue
      }
      const key = (
        {
          bord: 'outline',
          an: 'alignment',
          fn: 'fontname',
          fs: 'fontsize',
          c: 'primarycolour',
          '1c': 'primarycolour',
          '3c': 'outlinecolour',
          b: 'bold',
          i: 'italic',
          u: 'underline',
        } as Record<string, string>
      )[tag!]
      if (key && (tag === 'fn' || value.startsWith('&') || Number.isFinite(Number(value))))
        fields.set(key, value)
    }
  }
  return { name, overrides: readStyle(fields), placement, text, width, height }
}

// The two text parsers expose different subsets of ASS. Keep the style table
// and explicit tags separate so a later master edit can still cascade.
export function readAssPresentation(source: string) {
  const styles = new Map<string, Overrides>()
  const secondary = new Map<string, string>()
  const events: ReturnType<typeof dialogue>[] = []
  let section = ''
  let format: string[] = []
  let width = 0
  let height = 0
  for (const line of source.split(/\r?\n/)) {
    if (line.trim().startsWith('[')) {
      section = line.trim().toLowerCase()
      format = []
      continue
    }
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const key = line.slice(0, colon).trim().toLowerCase()
    const value = line.slice(colon + 1).trim()
    if (key === 'playresx') width = Number(value)
    if (key === 'playresy') height = Number(value)
    if (key === 'format')
      format = value
        .toLowerCase()
        .split(',')
        .map((s) => s.trim())
    if (key === 'style' && section.includes('styles')) {
      const values = value.split(',')
      const fields = new Map(format.map((name, i) => [name, values[i]?.trim() ?? '']))
      const name = fields.get('name')?.toLowerCase()
      if (name) {
        styles.set(name, readStyle(fields))
        const pending = color(fields.get('secondarycolour'))
        if (pending) secondary.set(name, pending)
      }
    }
    if (key === 'dialogue' && section === '[events]') {
      const values = value.split(',')
      const style = values[format.length ? format.indexOf('style') : 3]?.trim().toLowerCase() ?? ''
      events.push(
        dialogue(
          values.slice(format.length ? format.indexOf('text') : 9).join(','),
          style,
          width,
          height,
        ),
      )
    }
  }
  const base = styles.has('default') ? 'default' : styles.keys().next().value
  const master = resolveStyle(defaultStyle, base ? styles.get(base) : undefined)
  return {
    master,
    cue(index: number, current: SubtitleStyle = master) {
      const event = events[index]
      const overrides: Overrides = {}
      const named = event && styles.get(event.name)
      if (named) {
        for (const key of Object.keys(named) as (keyof SubtitleStyle)[]) {
          if (named[key] !== current[key]) Object.assign(overrides, { [key]: named[key] })
        }
      }
      const effects =
        event && readEffects(event.text, event.width, event.height, secondary.get(event.name))
      return {
        style: { ...overrides, ...event?.overrides },
        placement: event?.placement,
        ...(effects && { effects }),
      }
    },
  }
}
