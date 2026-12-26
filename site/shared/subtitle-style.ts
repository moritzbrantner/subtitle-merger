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

export function assDialogueText(text: string, overrides: Overrides = {}, x?: number, y?: number) {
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
  if (x !== undefined && y !== undefined)
    tags.push(`pos(${Math.round(x * 19.2)},${Math.round(y * 10.8)})`)
  const prefix = tags.length ? '{\\' + tags.join('\\') + '}' : ''
  // Escape literal user text separately from the control tags that we generate.
  return prefix + text.replace(/[{}]/g, '\\$&').replace(/\r?\n/g, '\\N')
}
