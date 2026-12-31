import { useState } from 'react'

type Props = {
  label: string
  name: string
  list?: string
  disabled: boolean
  onCommit: (name: string) => void
}

export function SpeakerField({ label, name, list, disabled, onCommit }: Props) {
  const [draft, setDraft] = useState<string>()
  return (
    <input
      aria-label={label}
      list={list}
      disabled={disabled}
      value={draft ?? name}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setDraft(undefined)
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
      onBlur={() => {
        const value = draft?.trim()
        setDraft(undefined)
        if (value !== undefined && value !== name) onCommit(value)
      }}
    />
  )
}
