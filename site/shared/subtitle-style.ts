import { partsForText, type CueEffects, type Point } from './cue-effects'
// ASS alignment follows the numeric keypad. All lengths use a 1080-unit canvas.
export const alignments = [
  'bottom-left',
  'bottom-center',
  'bottom-right',
  'middle-left',
  'middle-center',
  'middle-right',
  'top-left',
  'top-center',
  'top-right',
] as const

export type SubtitleStyle = {
  fontFamily: string
  fontSize: number
  color: string
  outlineColor: string
  outlineWidth: number
  bold: boolean
  italic: boolean
  underline: boolean
  alignment: (typeof alignments)[number]
}

export const defaultStyle: SubtitleStyle = {
  fontFamily: 'Arial',
  fontSize: 54,
  color: '#ffffff',
  outlineColor: '#101010',
  outlineWidth: 2,
  bold: false,
  italic: false,
  underline: false,
  alignment: 'bottom-center',
}

export type Overrides = Partial<SubtitleStyle>

export function resolveStyle(master = defaultStyle, overrides?: Overrides): SubtitleStyle {
  return { ...master, ...overrides }
}

export function previewStyle(style: SubtitleStyle) {
  return {
    color: style.color,
    fontFamily: style.fontFamily,
    fontSize: `max(11px, ${style.fontSize / 10.8}cqh)`,
    fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? 'italic' : 'normal',
    textDecoration: style.underline ? 'underline' : 'none',
    WebkitTextStroke: `${(2 * style.outlineWidth) / 10.8}cqh ${style.outlineColor}`,
    paintOrder: 'stroke fill',
  } as const
}

export function rgbHex(color: string) {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color
  const rgb = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  return rgb
    ? '#' +
        rgb
          .slice(1, 4)
          .map((n) => Number(n).toString(16).padStart(2, '0'))
          .join('')
    : '#ffffff'
}

function bgr(color: string) {
  const hex = rgbHex(color)
  return (hex.slice(5) + hex.slice(3, 5) + hex.slice(1, 3)).toUpperCase()
}

export function cleanFont(value: string) {
  return value.replace(/[{},\\\r\n]/g, '').trim() || defaultStyle.fontFamily
}

export function assStyle(name: string, style: SubtitleStyle, marginV: number) {
  const flag = (value: boolean) => (value ? -1 : 0)
  return [
    'Style: ' + name,
    cleanFont(style.fontFamily),
    style.fontSize,
    '&H00' + bgr(style.color),
    '&H000000FF',
    '&H00' + bgr(style.outlineColor),
    '&H80000000',
    flag(style.bold),
    flag(style.italic),
    flag(style.underline),
    0,
    100,
    100,
    0,
    0,
    1,
    style.outlineWidth,
    1,
    alignments.indexOf(style.alignment) + 1,
    40,
    40,
    marginV,
    1,
  ].join(',')
}

/**
 * Gives the track styles of a merged ASS file the chosen look. The merge writer stacks the tracks
 * upwards from the bottom edge, first track highest. Top-aligned text hangs from the top edge
 * instead, so there the margins are turned around and the first track stays the top line.
 */
export function styleMergedAss(content: string, style: SubtitleStyle) {
  const written = /^Style: ([^,\n]+),.*,(\d+),1$/gm
  const margins = Array.from(content.matchAll(written), (match) => Number(match[2]))
  const turned = style.alignment.startsWith('top')
    ? Math.min(...margins) + Math.max(...margins)
    : undefined
  return content.replace(written, (_, name: string, margin: string) =>
    assStyle(name, style, turned === undefined ? Number(margin) : turned - Number(margin)),
  )
}

// ASS uses the selected font. Keep the text inside SRT font tags.
export const srtFormatting = /<(\/?)([ibu])\s*>|<\/?font(?:\s[^<>]*)?>/gi

export function assDialogueText(
  text: string,
  overrides: Overrides = {},
  x?: number,
  y?: number,
  effects?: CueEffects,
  durationMs = 0,
  master = defaultStyle,
) {
  const tags: string[] = []
  if (overrides.fontFamily) tags.push('fn' + cleanFont(overrides.fontFamily))
  if (overrides.fontSize) tags.push('fs' + overrides.fontSize)
  if (overrides.color) tags.push('1c&H' + bgr(overrides.color) + '&')
  if (overrides.outlineColor) tags.push('3c&H' + bgr(overrides.outlineColor) + '&')
  if (overrides.outlineWidth !== undefined) tags.push('bord' + overrides.outlineWidth)
  if (overrides.alignment) tags.push('an' + (alignments.indexOf(overrides.alignment) + 1))
  for (const key of ['bold', 'italic', 'underline'] as const) {
    if (overrides[key] !== undefined) tags.push(key[0] + String(Number(overrides[key])))
  }
  const { move, fadeInMs = 0, fadeOutMs = 0, karaoke } = effects ?? {}
  if (move) {
    const coords = (p: Point) => [Math.round(p.xPercent * 19.2), Math.round(p.yPercent * 10.8)]
    const interval =
      move.startMs || move.endMs !== undefined
        ? [move.startMs, move.endMs ?? Math.round(durationMs)]
        : []
    tags.push('move(' + [...coords(move.from), ...coords(move.to), ...interval].join(',') + ')')
  } else if (x !== undefined && y !== undefined)
    tags.push('pos(' + Math.round(x * 19.2) + ',' + Math.round(y * 10.8) + ')')
  if (fadeInMs || fadeOutMs) tags.push('fad(' + fadeInMs + ',' + fadeOutMs + ')')
  if (karaoke) tags.push('2c&H' + bgr(karaoke.pending) + '&')
  const prefix = tags.length ? '{\\' + tags.join('\\') + '}' : ''
  const { italic, bold, underline } = resolveStyle(master, overrides)
  const inherited = { i: italic, b: bold, u: underline }
  const depth = { i: 0, b: 0, u: 0 }
  const escape = (s: string) =>
    s
      .replace(/[{}]/g, '\\$&')
      .replace(/\r?\n/g, '\\N')
      .replace(srtFormatting, (_, closing: string, name?: string) => {
        if (!name) return ''
        const tag = name.toLowerCase() as keyof typeof depth
        if (inherited[tag]) return ''
        const active = depth[tag] > 0
        depth[tag] = Math.max(0, depth[tag] + (closing ? -1 : 1))
        const enabled = depth[tag] > 0
        return active === enabled ? '' : '{\\' + tag + Number(enabled) + '}'
      })
  if (!karaoke) return prefix + escape(text)
  return (
    prefix +
    partsForText(karaoke, text, durationMs)
      .map((part) => '{\\' + karaoke.mode + part.cs + '}' + escape(part.text))
      .join('')
  )
}
