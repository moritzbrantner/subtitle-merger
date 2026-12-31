export type EditableLine = { startMs: number; endMs: number; text: string; minMs?: number }
export type LineEdit = EditableLine & { index: number }
export const initialTools = { query: '', replacement: '', matchCase: false, shiftMs: 100 }
export type ToolOptions = typeof initialTools

export function replacementPlan(lines: EditableLine[], options: ToolOptions) {
  const { query, replacement, matchCase } = options
  const changes: LineEdit[] = []
  const matches: number[] = []
  if (!query) return { changes, matches }
  const literal = new RegExp(query.replace(/[.*+?^$()|[\]\\]/g, '\\$&'), matchCase ? 'gu' : 'giu')
  for (const [index, line] of lines.entries()) {
    let found = false
    // Keep source override tags, voice markup and hard line breaks intact.
    const text = line.text
      .split(/(\{\\[^}]*\}|<[^>]+>|\\[Nnh])/g)
      .map((part, i) =>
        i % 2
          ? part
          : part.replace(literal, () => {
              found = true
              return replacement
            }),
      )
      .join('')
    if (found) matches.push(index)
    if (text !== line.text) changes.push({ ...line, index, text: text.trim() })
  }
  return { changes, matches }
}

export function overlapPlan(lines: EditableLine[]) {
  const ordered = lines.map((line, index) => ({ ...line, index })).sort((a, b) => a.startMs - b.startMs)
  const changes: LineEdit[] = []
  let nextStart = Infinity
  for (let i = ordered.length - 1; i >= 0; i--) {
    const line = ordered[i]!
    const next = ordered[i + 1]
    if (next && next.startMs !== line.startMs) nextStart = next.startMs
    if (line.endMs > nextStart) changes.push({ ...line, endMs: nextStart })
  }
  changes.reverse()
  return changes
}

export function shiftedLines(lines: EditableLine[], offset: number, limit: number) {
  const result = lines.map((line, index) => ({
    ...line,
    index,
    startMs: line.startMs + offset,
    endMs: line.endMs + offset,
  }))
  if (!offset || result.some((line) => line.startMs < (line.minMs ?? 0) || line.endMs > limit))
    return []
  return result
}

export function splitPoint(text: string, caret: number | undefined, fraction: number) {
  const valid = (n: number) =>
    n > 0 &&
    n < text.length &&
    text.slice(0, n).trim() &&
    text.slice(n).trim() &&
    !/[\uD800-\uDBFF]/.test(text.charAt(n - 1))
  if (caret !== undefined && valid(caret)) return caret
  const target = text.length * fraction
  let nearest: number | undefined
  for (const match of text.matchAll(/\s+/g)) {
    const index = match.index
    if (
      valid(index) &&
      (nearest === undefined || Math.abs(index - target) < Math.abs(nearest - target))
    )
      nearest = index
  }
  return nearest
}

export type RepeatedRun = {
  /** Index of the first line in the run. */
  index: number
  /** Lines in the run, including the first occurrence. */
  length: number
  /** Lines in one occurrence: 1 for A A A, 2 for A B A B A B. */
  period: number
  /** The repeated wording. Identifies the run while its position changes. */
  key: string
}

const minOccurrences = 3
const maxPeriod = 4

/** Finds wording that comes back at least three times in a row, as in speech model loops. */
export function repeatedRuns(lines: { text: string }[]) {
  const words = lines.map(({ text }) =>
    text
      .replace(/\{\\[^}]*\}|<[^>]+>|\\[Nnh]/g, ' ')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim(),
  )
  const runs: RepeatedRun[] = []
  for (let index = 0; index < words.length; index++) {
    for (let period = 1; period <= maxPeriod; period++) {
      let end = index
      while (words[end] && (end < index + period || words[end] === words[end - period])) end++
      const length = end - index
      if (length < period * minOccurrences) continue
      runs.push({ index, length, period, key: words.slice(index, index + period).join('\n') })
      index = end - 1
      break
    }
  }
  return runs
}
