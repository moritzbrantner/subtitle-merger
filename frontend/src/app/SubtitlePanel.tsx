import { Captions, FilePlus2, FileUp, Sparkles } from 'lucide-react'
import { useState } from 'react'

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
  // Kept here because the cue editor starts over for every track.
  const [ignoredRepeats, setIgnoredRepeats] = useState<string[]>([])

  function createTrack() {
    editor.appendAssets(duration, [
      manualTrack(messages.manual, duration, Math.min(Math.round(time), duration - 1)),
    ])
    setGeneratingView(false)
  }
  const tabs = (
    <div className="panel-tabs">
      <button
        aria-label={messages.sourceTrack}
        title={messages.sourceTrack}
        aria-pressed={!!track && !generatingView}
        disabled={!track}
        onClick={() => setGeneratingView(false)}
      >
        <Captions />
        <span>{messages.sourceTrack}</span>
      </button>
      <button
        aria-pressed={!track || generatingView}
        title={messages.transcribe}
        aria-label={messages.transcribe}
        onClick={() => setGeneratingView(true)}
      >
        <Sparkles />
        <span>{messages.transcribe}</span>
      </button>
    </div>
  )
  return (
    <aside className="editor-sidebar" aria-label={messages.sourceTrack}>
      {generatingView || !track ? (
        <>
          {tabs}
          <div className="panel-body">
            {hasAudio ? (
              <GenerationPanel
                messages={messages}
                locale={locale}
                settings={generation.settings}
                onChange={generation.setSettings}
                isGenerating={generation.isGenerating}
                generationMessage={generation.generationMessage}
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
        </>
      ) : (
        <CueEditor
          key={track.id}
          locale={locale}
          masterStyle={document.masterStyle}
          setMasterStyle={editor.setMasterStyle}
          track={track}
          ignoredRepeats={ignoredRepeats}
          ignoreRepeat={(key) => setIgnoredRepeats((current) => [...current, key])}
          messages={messages}
          duration={document.durationMs ?? duration}
          time={time}
          edit={editor.edit}
          editTrack={editor.editTrack}
          changeSpeaker={editor.changeSpeaker}
          seek={editor.setCurrentTimeMs}
        >
          {tabs}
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
                  {typeof entry.data?.exportLabel === 'string' ? entry.data.exportLabel : entry.label}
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
        </CueEditor>
      )}
    </aside>
  )
}
