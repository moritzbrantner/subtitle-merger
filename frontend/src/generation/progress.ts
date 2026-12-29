import type { GenerationSettings } from './client'
import type { SubtitleJobPhase, SubtitleJobProgress } from './types'

export type GenerationStep = {
  phase: SubtitleJobPhase
  state: 'waiting' | 'active' | 'done'
  startedAt?: number
  endedAt?: number
}

export type GenerationProgress = {
  steps: GenerationStep[]
  /** What the active step is doing now, such as downloading its model. */
  activity: SubtitleJobPhase
  percent?: number
  /** First measurement of the current activity, the basis for the time left. */
  measured?: { at: number; percent: number }
  /** When the percentage last changed. */
  changedAt?: number
}

export function planProgress(
  settings: Pick<GenerationSettings, 'alignment' | 'diarize' | 'targetLanguages'>,
): GenerationProgress {
  const phases: SubtitleJobPhase[] = ['transcribing']
  if (settings.alignment) phases.push('aligning')
  if (settings.diarize) phases.push('diarizing')
  if (settings.targetLanguages.length) phases.push('translating')
  return { steps: phases.map((phase) => ({ phase, state: 'waiting' })), activity: 'queued' }
}

/** Setup phases, such as loading a model, belong to the step that is already active. */
export function advanceProgress(
  progress: GenerationProgress,
  { phase, percent }: Pick<SubtitleJobProgress, 'phase' | 'percent'>,
  now: number,
): GenerationProgress {
  const active = Math.max(
    0,
    progress.steps.findIndex(({ state }) => state === 'active'),
  )
  const reported = progress.steps.findIndex((step) => step.phase === phase)
  // Reports can arrive late, but a finished step never starts again.
  if (reported >= 0 && reported < active) return progress
  const current = Math.max(active, reported)
  const steps = progress.steps.map((step, index): GenerationStep => {
    if (index < current && step.state !== 'done') return { ...step, state: 'done', endedAt: now }
    if (index === current && step.state === 'waiting') {
      return { ...step, state: 'active', startedAt: now }
    }
    return step
  })
  const same = phase === progress.activity && current === active
  const measured =
    percent === undefined ? undefined : ((same && progress.measured) || { at: now, percent })
  const changedAt = same && percent === progress.percent ? progress.changedAt : now
  return { steps, activity: phase, percent, measured, changedAt }
}

/**
 * Estimates only after enough progress to be useful. The speed comes from the last change, so the
 * time counts down until the next one. An overdue change gives no estimate.
 */
export function millisecondsLeft(
  { percent, measured, changedAt }: GenerationProgress,
  now: number,
) {
  if (percent === undefined || !measured || changedAt === undefined) return undefined
  const gained = percent - measured.percent
  const elapsed = changedAt - measured.at
  if (gained < 5 || elapsed < 3000) return undefined
  const left = (elapsed / gained) * (100 - percent) - (now - changedAt)
  return left > 0 ? left : undefined
}
