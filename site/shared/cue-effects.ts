export type Point = { xPercent: number; yPercent: number }
export type Motion = { from: Point; to: Point; startMs: number; endMs?: number }
export type Segment = { text: string; cs: number }
export type Karaoke = { mode: 'k' | 'kf'; pending: string; parts: Segment[] }
export type CueEffects = {
  fadeInMs?: number
  fadeOutMs?: number
  move?: Motion | undefined
  karaoke?: Karaoke | undefined
}
export type EffectCue = {
  startMs: number
  endMs: number
  text: string
  effects?: CueEffects | undefined
}

const fraction = (n: number) => Math.min(1, Math.max(0, n))
export function effectFrame(effects: CueEffects | undefined, elapsed: number, duration: number) {
  const { fadeInMs, fadeOutMs, move } = effects ?? {}
  const opacity = Math.min(
    fadeInMs ? fraction(elapsed / fadeInMs) : 1,
    fadeOutMs ? fraction((duration - elapsed) / fadeOutMs) : 1,
  )
  if (!move) return { opacity }
  const t = fraction((elapsed - move.startMs) / Math.max(1, (move.endMs ?? duration) - move.startMs))
  const lerp = (a: number, b: number) => a + (b - a) * t
  return {
    opacity,
    point: {
      xPercent: lerp(move.from.xPercent, move.to.xPercent),
      yPercent: lerp(move.from.yPercent, move.to.yPercent),
    },
  }
}

export function distribute(text: string, durationMs: number): Segment[] {
  const words = text.match(/\s*\S+\s*/gu) ?? []
  const total = Math.max(1, Math.round(durationMs / 10))
  const boundary = (i: number) => Math.round((i * total) / words.length)
  return words.map((word, i) => ({ text: word, cs: boundary(i + 1) - boundary(i) }))
}

// Preserve imported syllable boundaries until the text changes. A word edit
// with the same count can still use the original timings.
export function partsForText(karaoke: Karaoke, text: string, durationMs: number) {
  if (karaoke.parts.map((p) => p.text).join('') === text) return karaoke.parts
  const parts = distribute(text, durationMs)
  return parts.length === karaoke.parts.length
    ? parts.map((part, i) => ({ ...part, cs: karaoke.parts[i]!.cs }))
    : parts
}

export function readEffects(
  raw: string,
  width: number,
  height: number,
  secondary?: string,
): CueEffects | undefined {
  const effects: CueEffects = {}
  const parts: Segment[] = []
  let mode: Karaoke['mode'] = 'k'
  let pending = secondary ?? '#ff0000'
  let prefix = ''
  for (const token of raw.match(/\{[^}]*\}|[^{]+/g) ?? []) {
    if (!token.startsWith('{')) {
      const text = token.replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ')
      const part = parts.at(-1)
      if (part) part.text += text
      else prefix += text
      continue
    }
    const fade = token.match(/\\fad\(\s*(\d+)\s*,\s*(\d+)\s*\)/)
    if (fade) {
      effects.fadeInMs = Number(fade[1])
      effects.fadeOutMs = Number(fade[2])
    }
    const motion = token.match(/\\move\(([^)]*)\)/)
    if (motion && width > 0 && height > 0) {
      const values = motion[1]!.split(',').map(Number)
      if ((values.length === 4 || values.length === 6) && values.every(Number.isFinite)) {
        const point = (i: number) => ({
          xPercent: (values[i]! * 100) / width,
          yPercent: (values[i + 1]! * 100) / height,
        })
        effects.move = {
          from: point(0),
          to: point(2),
          startMs: values[4] ?? 0,
          ...(values.length === 6 && { endMs: values[5]! }),
        }
      }
    }
    const color = token.match(/\\2c&H([a-fA-F0-9]{2})([a-fA-F0-9]{2})([a-fA-F0-9]{2})&?/)
    if (color) pending = ('#' + color[3] + color[2] + color[1]).toLowerCase()
    for (const [, kind, cs] of token.matchAll(/\\(kf|K|k)(\d+)/g)) {
      if (kind !== 'k') mode = 'kf'
      parts.push({ text: prefix, cs: Number(cs) })
      prefix = ''
    }
  }
  if (parts.length) effects.karaoke = { mode, pending, parts }
  return Object.keys(effects).length ? effects : undefined
}

export function positionTransform(alignment: string) {
  const x = alignment.endsWith('left') ? 0 : alignment.endsWith('right') ? -100 : -50
  const y = alignment.startsWith('top') ? 0 : alignment.startsWith('bottom') ? -100 : -50
  return 'translate(' + x + '%, ' + y + '%)'
}
