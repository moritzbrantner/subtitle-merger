import { Check, KeyRound, LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import type { AppMessages } from '../localization'
import type { SpeakerAccessPlatform } from '../platform'

const modelUrl = 'https://huggingface.co/pyannote/speaker-diarization-community-1'
const tokenUrl = 'https://huggingface.co/settings/tokens'

type SpeakerAccessProps = {
  messages: AppMessages
  access: SpeakerAccessPlatform
  disabled: boolean
  unlocked: boolean
  onUnlockedChange: (unlocked: boolean) => void
}

/** Asks for a Hugging Face token once, to download the gated speaker model into this browser. */
export function SpeakerAccess({
  messages,
  access,
  disabled,
  unlocked,
  onUnlockedChange,
}: SpeakerAccessProps) {
  const input = useRef<HTMLInputElement>(null)
  const download = useRef<AbortController>(undefined)
  const [status, setStatus] = useState<string>()
  const [error, setError] = useState<string>()
  useEffect(() => () => download.current?.abort(), [])

  async function unlock(event: FormEvent) {
    event.preventDefault()
    const token = input.current?.value.trim()
    if (!token) return
    const controller = new AbortController()
    download.current = controller
    setError(undefined)
    setStatus(messages.unlocking)
    try {
      await access.unlock(token, setStatus, controller.signal)
      if (input.current) input.current.value = ''
      onUnlockedChange(true)
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : messages.jobPhases.failed)
      }
    } finally {
      if (!controller.signal.aborted) setStatus(undefined)
    }
  }

  if (unlocked) {
    return (
      <div className="speaker-access">
        <p>
          <Check size={14} /> {messages.speakersReady}
        </p>
        <button
          type="button"
          className="secondary"
          disabled={disabled}
          onClick={() => void access.lock().then(() => onUnlockedChange(false))}
        >
          {messages.removeSpeakerModel}
        </button>
      </div>
    )
  }
  return (
    <form className="speaker-access" onSubmit={(event) => void unlock(event)}>
      <p>
        {messages.speakerTokenHelp}{' '}
        <a href={modelUrl} target="_blank" rel="noreferrer">
          {messages.speakerTerms}
        </a>
        {' · '}
        <a href={tokenUrl} target="_blank" rel="noreferrer">
          {messages.createToken}
        </a>
      </p>
      <label>
        {messages.hfToken}
        <input
          ref={input}
          type="password"
          placeholder="hf_…"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled || !!status}
        />
      </label>
      <button type="submit" className="secondary" disabled={disabled || !!status}>
        {status ? <LoaderCircle className="spin" size={14} /> : <KeyRound size={14} />}
        {messages.unlockSpeakers}
      </button>
      {status && <small role="status">{status}</small>}
      {error && (
        <p className="speaker-access-error" role="alert">
          {error}
        </p>
      )}
      <small>{messages.tokenPrivacy}</small>
    </form>
  )
}
