import { LoaderCircle, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'

import { fetchGenerationPreflight, type GenerationPreflight } from '../generation/client'
import { formatLanguageName, type AppMessages, type Locale } from '../localization'

const languageOptions = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl'] as const

type GenerationPanelProps = {
  messages: AppMessages
  locale: Locale
  sourceLanguage: string
  targetLanguage: string
  draft: boolean
  onDraftChange: (enabled: boolean) => void
  diarize: boolean
  isGenerating: boolean
  generationMessage?: string
  onSourceLanguageChange: (language: string) => void
  onTargetLanguageChange: (language: string) => void
  onDiarizeChange: (enabled: boolean) => void
  onCancel: () => void
  onGenerate: () => void
}

export function GenerationPanel({
  messages,
  locale,
  draft,
  onDraftChange,
  sourceLanguage,
  targetLanguage,
  diarize,
  isGenerating,
  generationMessage,
  onSourceLanguageChange,
  onTargetLanguageChange,
  onDiarizeChange,
  onGenerate,
  onCancel,
}: GenerationPanelProps) {
  const [readiness, setReadiness] = useState<GenerationPreflight>()
  const [readinessError, setReadinessError] = useState<string>()
  useEffect(() => {
    const controller = new AbortController()
    void fetchGenerationPreflight(fetch, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) {
          setReadiness(value)
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setReadinessError(error instanceof Error ? error.message : messages.jobPhases.failed)
        }
      },
    )
    return () => controller.abort()
  }, [messages])

  return (
    <section className="generation-panel" aria-labelledby="generation-heading">
      <h2 id="generation-heading">{messages.generateSubtitles}</h2>

      <div className="language-pair">
        <label>
          {messages.sourceLanguage}
          <select
            value={sourceLanguage}
            disabled={isGenerating}
            onChange={(event) => onSourceLanguageChange(event.currentTarget.value)}
          >
            <option value="">{messages.noSourceLanguage}</option>
            {languageOptions.map((code) => (
              <option key={code} value={code}>
                {formatLanguageName(locale, code)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {messages.translateTo}
          <select
            value={targetLanguage}
            disabled={isGenerating || !sourceLanguage}
            onChange={(event) => onTargetLanguageChange(event.currentTarget.value)}
          >
            <option value="">{messages.noTranslation}</option>
            {languageOptions
              .filter((code) => code !== sourceLanguage)
              .map((code) => (
                <option key={code} value={code}>
                  {formatLanguageName(locale, code)}
                </option>
              ))}
          </select>
        </label>
      </div>
      {!sourceLanguage && <small>{messages.translateHint}</small>}
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={draft}
          disabled={isGenerating}
          onChange={(event) => onDraftChange(event.target.checked)}
        />
        {messages.draft}
      </label>
      {readiness?.diarizationAvailable && (
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={diarize}
            disabled={isGenerating}
            onChange={(event) => onDiarizeChange(event.currentTarget.checked)}
          />
          {messages.identifySpeakers}
        </label>
      )}
      <button className="primary generate-button" disabled={isGenerating} onClick={onGenerate}>
        {isGenerating ? <LoaderCircle className="spin" /> : <Sparkles />}
        {isGenerating ? messages.generationRunning : messages.generateSubtitles}
      </button>
      {isGenerating && (
        <button className="secondary" onClick={onCancel}>
          {messages.cancel}
        </button>
      )}
      {(generationMessage || readinessError) && (
        <p className="generation-status" role="status">
          {generationMessage || readinessError}
        </p>
      )}
      {readiness && (
        <details>
          <summary>
            {readiness.modelDownloadsAutomatic
              ? messages.modelSetupNotice
              : messages.modelCacheOnlyNotice}
          </summary>
          <p>
            {messages.modelCache} · {readiness.cacheDir}
          </p>
          {!readiness.diarizationAvailable && <p>{messages.speakerUnavailable}</p>}
        </details>
      )}
    </section>
  )
}
