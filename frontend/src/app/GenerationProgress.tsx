import { Check, Circle, LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'

import { millisecondsLeft, type GenerationProgress as Progress } from '../generation/progress'
import type { AppMessages } from '../localization'

function clock(ms: number) {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

const icons = {
  waiting: <Circle size={14} />,
  active: <LoaderCircle size={14} className="spin" />,
  done: <Check size={14} />,
}

export function GenerationProgress({
  messages,
  progress,
}: {
  messages: AppMessages
  progress: Progress
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const percent = progress.percent === undefined ? undefined : Math.floor(progress.percent)
  const left = millisecondsLeft(progress, now)
  return (
    <ol className="generation-progress">
      {progress.steps.map(({ phase, state, startedAt, endedAt }) => (
        <li key={phase} data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
          {icons[state]}
          <span>{messages.jobPhases[phase]}</span>
          {startedAt !== undefined && <time>{clock((endedAt ?? now) - startedAt)}</time>}
          {state === 'active' && (
            <>
              <div
                role="progressbar"
                aria-label={messages.jobPhases[phase]}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <span style={percent === undefined ? undefined : { width: `${percent}%` }} />
              </div>
              <small>
                <span role="status">{messages.jobPhases[progress.activity]}</span>
                {percent !== undefined && ` ${percent}%`}
                {left !== undefined && ` · ${clock(left)} ${messages.timeLeft}`}
              </small>
            </>
          )}
        </li>
      ))}
    </ol>
  )
}
