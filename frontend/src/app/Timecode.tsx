import { useState } from 'react'

import { formatTime, parseTime } from './cue-edit'

type Props = {
  label: string
  value: number
  min: number
  max: number
  error: string
  onCommit: (ms: number) => void
}

export function Timecode({ label, value, min, max, error, onCommit }: Props) {
  const [draft, setDraft] = useState<string>()
  const [invalid, setInvalid] = useState(false)
  const display = formatTime(Math.round(value))
  function commit() {
    if (draft === undefined) {
      return
    }
    const next = parseTime(draft)
    setDraft(undefined)
    if (next === undefined || next < min || next > max) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    if (next !== value) {
      onCommit(next)
    }
  }
  return (
    <span className="timecode">
      <input
        aria-label={label}
        title={label}
        className="time-field"
        aria-invalid={invalid}
        data-live-edit={draft === undefined ? '' : undefined}
        value={draft ?? display}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setDraft(event.target.value)
          setInvalid(false)
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setDraft(undefined)
            setInvalid(false)
          } else if (event.key === 'Enter') {
            event.currentTarget.blur()
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            const delta = (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 100 : 1)
            const next = Math.round((parseTime(draft ?? display) ?? value) + delta)
            if (next >= min && next <= max) {
              setDraft(undefined)
              setInvalid(false)
              onCommit(next)
            }
          }
        }}
      />
      {invalid && <span role="alert">{error}</span>}
    </span>
  )
}
