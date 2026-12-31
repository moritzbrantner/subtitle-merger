import { Button } from '@moritzbrantner/ui/components/stable/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@moritzbrantner/ui/components/stable/dialog'
import { Label } from '@moritzbrantner/ui/components/stable/label'
import { useMemo, useRef, useState } from 'react'

import { getMessages, type Locale } from './localization'
import {
  exportSubtitleTrack,
  listEditableSubtitleTracks,
  subtitleFileStem,
  type SubtitleExportFormat,
} from './subtitle-export'
import { downloadSubtitleExport, resolveExportTrackId } from './subtitle-export-ui'
import type { SubtitleDocument } from './subtitle-session'

import './SubtitleExportDialog.css'

type SubtitleExportDialogProps = {
  open: boolean
  document: SubtitleDocument
  mediaStem: string
  selectedTrackIds?: string[]
  locale: Locale
  onClose: () => void
}

function restoreFileMenuFocus(event: Event) {
  const fileButton = window.document.querySelector<HTMLElement>('button[aria-controls="file-menu"]')
  if (!fileButton) {
    return
  }

  event.preventDefault()
  fileButton.focus()
}

export function SubtitleExportDialog({
  open,
  document: subtitleDocument,
  mediaStem,
  selectedTrackIds,
  locale,
  onClose,
}: SubtitleExportDialogProps) {
  const messages = getMessages(locale)
  const tracks = useMemo(() => listEditableSubtitleTracks(subtitleDocument), [subtitleDocument])
  const [chosenTrack, setTrackId] = useState<string>()
  const trackId = resolveExportTrackId(tracks, chosenTrack ? [chosenTrack] : selectedTrackIds) ?? ''
  const [format, setFormat] = useState<SubtitleExportFormat>('srt')
  // A typed name belongs to one track. Another track starts from its own language again.
  const [typedName, setTypedName] = useState<{ trackId: string; name: string }>()
  const track = tracks.find((candidate) => candidate.id === trackId)
  const language = track?.language
  const suggestedName = subtitleFileStem(mediaStem, language)
  const name = typedName?.trackId === trackId ? typedName.name : suggestedName
  const [speakerNames, setSpeakerNames] = useState(false)
  const [error, setError] = useState<string>()
  const trackSelectRef = useRef<HTMLSelectElement>(null)
  function exportTrack() {
    if (!trackId) {
      setError(messages.chooseTrack)
      return
    }

    try {
      const fileStem = name.trim() || suggestedName
      downloadSubtitleExport(
        exportSubtitleTrack(subtitleDocument, trackId, format, fileStem, speakerNames),
      )
      onClose()
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : messages.exportFailed)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose()
        }
      }}
    >
      <DialogContent
        className="subtitle-export-dialog"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          if (!trackSelectRef.current) {
            return
          }
          event.preventDefault()
          trackSelectRef.current.focus()
        }}
        onCloseAutoFocus={restoreFileMenuFocus}
      >
        <DialogHeader className="subtitle-export-heading">
          <div>
            <DialogDescription className="eyebrow">{messages.exportEyebrow}</DialogDescription>
            <DialogTitle>{messages.exportHeading}</DialogTitle>
          </div>
          <DialogClose asChild>
            <Button
              className="subtitle-export-close"
              variant="ghost"
              size="icon-sm"
              type="button"
              aria-label={messages.closeExportDialog}
            >
              ×
            </Button>
          </DialogClose>
        </DialogHeader>

        {tracks.length > 0 ? (
          <div className="subtitle-export-fields">
            <div className="subtitle-export-field">
              <Label htmlFor="subtitle-export-track">{messages.track}</Label>
              <select
                ref={trackSelectRef}
                id="subtitle-export-track"
                value={trackId}
                onChange={(event) => setTrackId(event.currentTarget.value)}
              >
                {tracks.map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.label}
                  </option>
                ))}
              </select>
            </div>

            <fieldset>
              <legend>{messages.format}</legend>
              <label>
                <input
                  type="radio"
                  name="subtitle-export-format"
                  value="srt"
                  checked={format === 'srt'}
                  onChange={() => setFormat('srt')}
                />
                SRT
              </label>
              <label>
                <input
                  type="radio"
                  name="subtitle-export-format"
                  value="webvtt"
                  checked={format === 'webvtt'}
                  onChange={() => setFormat('webvtt')}
                />
                WebVTT
              </label>
              <label>
                <input
                  type="radio"
                  name="subtitle-export-format"
                  value="ass"
                  checked={format === 'ass'}
                  onChange={() => setFormat('ass')}
                />
                ASS
              </label>
            </fieldset>

            {format === 'srt' && track?.hasSpeakers && (
              <label className="subtitle-export-speakers">
                <input
                  type="checkbox"
                  checked={speakerNames}
                  onChange={(event) => setSpeakerNames(event.currentTarget.checked)}
                />
                {messages.exportSpeakerNames}
              </label>
            )}

            <div className="subtitle-export-field">
              <Label htmlFor="subtitle-export-name">{messages.fileName}</Label>
              <div className="subtitle-export-name">
                <input
                  id="subtitle-export-name"
                  value={name}
                  spellCheck={false}
                  onChange={(event) => setTypedName({ trackId, name: event.currentTarget.value })}
                />
                <span>.{format === 'webvtt' ? 'vtt' : format}</span>
              </div>
              <small>{messages.fileNameHint}</small>
            </div>
          </div>
        ) : (
          <p className="subtitle-export-empty">{messages.noEditableTracks}</p>
        )}

        {error ? (
          <p className="subtitle-export-error" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {messages.cancel}
            </Button>
          </DialogClose>
          <Button type="button" disabled={tracks.length === 0 || !trackId} onClick={exportTrack}>
            {messages.export}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
