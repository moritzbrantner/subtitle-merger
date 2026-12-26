import { Captions, FilePlus2, FileUp, Sparkles } from 'lucide-react'

import type { useSubtitleGeneration } from '../generation/useSubtitleGeneration'
import type { AppMessages, Locale } from '../localization'
import { manualTrack } from './cue-edit'
import { CueEditor } from './CueEditor'
import { GenerationPanel } from './GenerationPanel'
import type { useSubtitleEditorSession } from './useSubtitleEditorSession'

type Props = {
  messages: AppMessages
  locale: Locale
  editor: ReturnType<typeof useSubtitleEditorSession>
  generation: ReturnType<typeof useSubtitleGeneration>
  hasAudio: boolean
  duration: number
  generatingView: boolean
  setGeneratingView: (open: boolean) => void
  onImport: () => void
}

export function SubtitlePanel({
  messages,
  locale,
  editor,
  generation,
  duration,
  hasAudio,
  generatingView,
  setGeneratingView,
  onImport,
}: Props) {
  const { document, tracks, activeTrack: track } = editor
  const time = document.currentTimeMs ?? 0

  function createTrack() {
    editor.appendAssets(duration, [
      manualTrack(messages.manual, duration, Math.min(Math.round(time), duration - 1)),
    ])
    setGeneratingView(false)
  }
  return (
    <aside className="editor-sidebar" aria-label={messages.sourceTrack}>
      <div className="panel-tabs">
        <button
          aria-pressed={!!track && !generatingView}
          disabled={!track}
          onClick={() => setGeneratingView(false)}
        >
          <Captions />
          {messages.sourceTrack}
        </button>
        <button
          aria-pressed={!track || generatingView}
          aria-label={messages.transcribe}
          onClick={() => setGeneratingView(true)}
        >
          <Sparkles />
          {messages.transcribe}
        </button>
      </div>
      {generatingView || !track ? (
        <div className="panel-body">
          {hasAudio ? (
            <GenerationPanel
              messages={messages}
              locale={locale}
              sourceLanguage={generation.sourceLanguage}
              targetLanguage={generation.targetLanguage}
              draft={generation.draft}
              onDraftChange={generation.setDraft}
              diarize={generation.diarize}
              isGenerating={generation.isGenerating}
              generationMessage={generation.generationMessage}
              onSourceLanguageChange={generation.setSourceLanguage}
              onTargetLanguageChange={generation.setTargetLanguage}
              onDiarizeChange={generation.setDiarize}
              onCancel={generation.cancel}
              onGenerate={() => void generation.generate()}
            />
          ) : (
            <p role="status">{messages.noAudio}</p>
          )}
          <div className="manual-actions">
            <button className="secondary" onClick={onImport}>
              <FileUp />
              {messages.importText}
            </button>
            <button className="secondary" onClick={createTrack}>
              <FilePlus2 />
              {messages.newTrack}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="track-actions">
            <select
              aria-label={messages.track}
              value={track.id}
              onChange={(event) => {
                const selected = tracks.find((entry) => entry.id === event.target.value)
                if (selected) {
                  editor.workbench.onSelectionChange({
                    trackIds: [selected.id],
                    itemIds: selected.items.map((item) => item.id),
                  })
                }
              }}
            >
              {tracks.map((entry) => (
                <option value={entry.id} key={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
            <button title={messages.importText} aria-label={messages.importText} onClick={onImport}>
              <FileUp />
            </button>
            <button title={messages.newTrack} aria-label={messages.newTrack} onClick={createTrack}>
              <FilePlus2 />
            </button>
          </div>
          <CueEditor
            key={track.id}
            track={track}
            messages={messages}
            duration={document.durationMs ?? duration}
            time={time}
            edit={editor.edit}
            seek={editor.setCurrentTimeMs}
          />
        </>
      )}
    </aside>
  )
}
