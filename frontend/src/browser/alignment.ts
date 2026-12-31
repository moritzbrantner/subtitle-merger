import {
  runBrowserWorker,
  type BrowserTranscriptionProgress,
} from '../../../site/lib/browser-transcription'
import type { GeneratedCue } from '../generation/types'

export type AlignedTimes = { startSeconds: number; endSeconds: number; confidence: number } | null

// In a labelled conversation, spoken lines scored above 0.6 and invented ones below 0.2.
const doubtfulConfidence = 0.2

/** Lists the lines whose words barely match the sound, as in "3, 7–9". */
export function doubtfulLines(times: readonly AlignedTimes[]) {
  const ranges: [number, number][] = []
  for (const [index, time] of times.entries()) {
    if (time && time.confidence >= doubtfulConfidence) continue
    const last = ranges.at(-1)
    if (last?.[1] === index) last[1] = index + 1
    else ranges.push([index + 1, index + 1])
  }
  return ranges.map(([first, last]) => (first === last ? first : `${first}–${last}`)).join(', ')
}

/** Moves lines to their spoken words. Unmatched lines keep their times, cut where a neighbour moved in. */
export function applyAlignment(cues: readonly GeneratedCue[], times: readonly AlignedTimes[]) {
  let previousEnd = 0
  return cues.map((cue, index) => {
    const found = times[index]
    let startMs = found ? Math.round(found.startSeconds * 1000) : cue.startMs
    let endMs = found ? Math.round(found.endSeconds * 1000) : cue.endMs
    const next = times.slice(index + 1).find(Boolean)
    if (!found) {
      if (previousEnd < endMs) startMs = Math.max(startMs, previousEnd)
      const limit = next ? Math.round(next.startSeconds * 1000) : endMs
      if (limit > startMs) endMs = Math.min(endMs, limit)
    }
    endMs = Math.max(endMs, startMs + 1)
    previousEnd = endMs
    return { ...cue, startMs, endMs }
  })
}

export function alignWords(
  samples: Float32Array,
  cues: readonly GeneratedCue[],
  language: string,
  onProgress: (progress: BrowserTranscriptionProgress) => void,
  signal: AbortSignal,
): Promise<AlignedTimes[]> {
  const segments = cues.map(({ startMs, endMs, text }) => ({
    startSeconds: startMs / 1000,
    endSeconds: endMs / 1000,
    text,
  }))
  return runBrowserWorker<AlignedTimes[]>(
    'alignment-worker.js',
    { samples, segments, language },
    { signal, onProgress },
  )
}
