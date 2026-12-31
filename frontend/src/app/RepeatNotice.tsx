import type { RepeatedRun } from '../../../site/shared/cue-tools'
import type { AppMessages } from '../localization'

type Props = {
  messages: AppMessages
  run: RepeatedRun
  text: string
  /** Runs waiting for a decision, including this one. */
  remaining: number
  disabled: boolean
  onShow: () => void
  onKeepFirst: () => void
  onIgnore: () => void
}

/** Speakers and choruses repeat themselves too, so nothing is removed without a click. */
export function RepeatNotice({
  messages,
  run,
  text,
  remaining,
  disabled,
  onShow,
  onKeepFirst,
  onIgnore,
}: Props) {
  return (
    <section className="repeat-notice" aria-label={messages.repeatedLines}>
      <p title={messages.repeatedLinesHelp}>
        <strong>
          {messages.repeatedLines} {run.index + 1}–{run.index + run.length}
        </strong>{' '}
        “{text}”
      </p>
      {remaining > 1 && <small>+{remaining - 1}</small>}
      <button onClick={onShow}>{messages.showLines}</button>
      <button disabled={disabled} title={messages.repeatedLinesHelp} onClick={onKeepFirst}>
        {messages.keepFirst}
      </button>
      <button onClick={onIgnore}>{messages.keepAll}</button>
    </section>
  )
}
