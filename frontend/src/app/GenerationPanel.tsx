import { Sparkles, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import type { GenerationSettings, GenerationPreflight } from '../generation/client'
import type { GenerationProgress as Progress } from '../generation/progress'
import { formatLanguageName, type AppMessages, type Locale } from '../localization'
import { platform } from '../platform'
import { GenerationProgress } from './GenerationProgress'
import { SpeakerAccess } from './SpeakerAccess'

const languageOptions = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl'] as const

type GenerationPanelProps = {
  messages: AppMessages
  locale: Locale
  settings: GenerationSettings
  onChange: (settings: GenerationSettings) => void
  isGenerating: boolean
  generationMessage?: string
  progress?: Progress
  onCancel: () => void
  onGenerate: () => void
}

export function GenerationPanel({
  messages,
  locale,
  settings,
  onChange,
  isGenerating,
  generationMessage,
  progress,
  onGenerate,
  onCancel,
}: GenerationPanelProps) {
  const { model, alignment, diarize, speakerCount, sourceLanguage, targetLanguages } = settings
  const change = (patch: Partial<GenerationSettings>) => onChange({ ...settings, ...patch })
  const candidates = languageOptions.filter(
    (code) => code !== sourceLanguage && !targetLanguages.includes(code),
  )
  const available = candidates.filter((code) =>
    platform.generation.canTranslate(sourceLanguage, code),
  )
  const [readiness, setReadiness] = useState<GenerationPreflight>()
  const [readinessError, setReadinessError] = useState<string>()
  const unavailable = readiness?.unavailableReason
  const { alignmentDownload, speakerAccess, speakerModels = [] } = platform.generation
  const speakerModel = speakerModels.find(({ id }) => id === settings.speakerModel)
  const needsAccess = diarize && !!speakerModel?.gated
  const [unlocked, setUnlocked] = useState(!speakerAccess)
  useEffect(() => {
    let active = true
    speakerAccess?.isUnlocked().then(
      (value) => {
        if (active) setUnlocked(value)
      },
      () => {
        // Without readable storage the model stays locked and can be unlocked again.
      },
    )
    return () => {
      active = false
    }
  }, [speakerAccess])
  useEffect(() => {
    const controller = new AbortController()
    void platform.generation.preflight(controller.signal).then(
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

  if (isGenerating && progress) {
    return (
      <section className="generation-panel" aria-labelledby="generation-heading">
        <h2 id="generation-heading">{messages.generationRunning}</h2>
        <GenerationProgress messages={messages} progress={progress} />
        <button className="secondary" onClick={onCancel}>
          {messages.cancel}
        </button>
      </section>
    )
  }

  return (
    <section className="generation-panel" aria-labelledby="generation-heading">
      <h2 id="generation-heading">{messages.transcriptionSettings}</h2>
      <div className="language-pair">
        <label>
          {messages.model}
          <select
            value={model}
            disabled={isGenerating}
            onChange={(event) => {
              const selected = platform.generation.models.find((id) => id === event.target.value)
              if (selected) change({ model: selected })
            }}
          >
            {platform.generation.models.map((id) => (
              <option key={id} value={id}>
                Whisper {id[0].toUpperCase() + id.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {messages.sourceLanguage}
          <select
            value={sourceLanguage}
            disabled={isGenerating}
            onChange={(event) => {
              const language = event.currentTarget.value
              change({
                sourceLanguage: language,
                targetLanguages: language
                  ? targetLanguages.filter(
                      (code) => code !== language && platform.generation.canTranslate(language, code),
                    )
                  : [],
              })
            }}
          >
            {!platform.generation.requiresLanguage && (
              <option value="">{messages.noSourceLanguage}</option>
            )}
            {languageOptions.map((code) => (
              <option key={code} value={code}>
                {formatLanguageName(locale, code)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="generation-switches">
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={alignment}
            disabled={isGenerating}
            onChange={(event) => change({ alignment: event.target.checked })}
          />
          {messages.wordAlignment}
        </label>
        {readiness?.diarizationAvailable && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={diarize}
              disabled={isGenerating}
              onChange={(event) => change({ diarize: event.target.checked })}
            />
            {messages.identifySpeakers}
          </label>
        )}
      </div>
      {alignment && alignmentDownload && (
        <small>
          {messages.alignmentHint} {alignmentDownload(sourceLanguage)}.
        </small>
      )}
      {diarize && speakerModels.length > 1 && (
        <div className="speaker-count">
          <label>
            {messages.speakerModel}
            <select
              value={settings.speakerModel}
              disabled={isGenerating}
              onChange={(event) => change({ speakerModel: event.target.value })}
            >
              {speakerModels.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <small>
            {speakerModel?.gated ? messages.gatedSpeakerModel : messages.openSpeakerModel}
          </small>
        </div>
      )}
      {needsAccess && speakerAccess && (
        <SpeakerAccess
          messages={messages}
          access={speakerAccess}
          disabled={isGenerating}
          unlocked={unlocked}
          onUnlockedChange={setUnlocked}
        />
      )}
      {diarize && !speakerModels.length && (
        <div className="speaker-count">
          <label>
            {messages.speakerCount}
            <select
              value={speakerCount ?? ''}
              disabled={isGenerating}
              onChange={(event) =>
                change({ speakerCount: Number(event.target.value) || undefined })
              }
            >
              <option value="">Auto</option>
              {Array.from({ length: 32 }, (_, i) => (
                <option key={i + 1}>{i + 1}</option>
              ))}
            </select>
          </label>
          <small>{messages.diarizationHint}</small>
        </div>
      )}
      <div className="translation-options">
        <label>
          {messages.translateTo}
          <select
            value=""
            disabled={isGenerating || !sourceLanguage || !available.length}
            onChange={(event) => change({ targetLanguages: [...targetLanguages, event.target.value] })}
          >
            <option value="" disabled>
              {targetLanguages.length ? messages.addLanguage : messages.noTranslation}
            </option>
            {available.map((code) => (
              <option key={code} value={code}>
                {formatLanguageName(locale, code)}
              </option>
            ))}
          </select>
        </label>
        {targetLanguages.map((code) => (
          <button
            type="button"
            className="secondary"
            key={code}
            disabled={isGenerating}
            aria-label={messages.removeLanguage + ' ' + formatLanguageName(locale, code)}
            onClick={() =>
              change({ targetLanguages: targetLanguages.filter((language) => language !== code) })
            }
          >
            {formatLanguageName(locale, code)} <X size={12} />
          </button>
        ))}
      </div>
      {sourceLanguage && available.length < candidates.length && (
        <small>{messages.translationUnavailable}</small>
      )}
      {!sourceLanguage && <small>{messages.translateHint}</small>}
      <button
        className="primary generate-button"
        disabled={isGenerating || !!unavailable || (needsAccess && !unlocked)}
        onClick={onGenerate}
      >
        <Sparkles />
        {messages.generateSubtitles}
      </button>
      {(generationMessage || readinessError || unavailable) && (
        <p className="generation-status" role="status">
          {generationMessage || readinessError || unavailable}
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
