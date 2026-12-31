import { FolderOpen, LaptopMinimal, LoaderCircle, Upload } from 'lucide-react'

import type { AppMessages } from '../localization'
import { platform } from '../platform'

function MediaArtwork() {
  return (
    <svg className="media-art" viewBox="0 0 640 172" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="wave-ink">
          <stop stopColor="#8464fa" stopOpacity="0" />
          <stop offset=".27" stopColor="#9370fd" />
          <stop offset=".73" stopColor="#50b6d7" />
          <stop offset="1" stopColor="#4dd8c0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path stroke="var(--line-strong)" d="M1 22H639 M1 88H639 M1 142H639" />
      <path
        stroke="var(--quiet)"
        d={Array.from({ length: 65 }, (_, i) => 'M' + i * 10 + ' 22v-' + (i % 5 === 0 ? 13 : 5)).join(
          ' ',
        )}
      />
      <path
        stroke="url(#wave-ink)"
        strokeWidth="3"
        d={Array.from({ length: 159 }, (_, i) => {
          const height =
            1 +
            (0.25 + 0.75 * Math.abs(Math.sin(i * 8.73))) *
              (3 + 42 * Math.sin(i / 12) ** 4 + 12 * Math.cos(i / 4) ** 4)
          return 'M' + (i * 4 + 4) + ' ' + (84 - height) + 'v' + height * 2
        }).join(' ')}
      />
      <path
        stroke="var(--brand)"
        strokeWidth="11"
        opacity=".8"
        d="M20 155h104m7 0h62m14 0h137m8 0h117m34 0h110"
      />
      <path fill="var(--brand)" d="M277 2h18v13l-9 9-9-9z" />
      <path stroke="var(--brand)" strokeWidth="2" d="M286 20v152" />
    </svg>
  )
}

type Props = {
  messages: AppMessages
  loading: boolean
  onBrowse: () => void
  onPath: () => void
  onCancel: () => void
}

export function ImportMedia({ messages, loading, onBrowse, onPath, onCancel }: Props) {
  return (
    <section className="import-stage">
      <div className="drop-area">
        <MediaArtwork />
        <h2>{messages.drop}</h2>
        <p>{messages.dropHelp}</p>
        <div className="import-actions">
          <button className="primary" onClick={onBrowse} disabled={loading}>
            {loading ? <LoaderCircle className="spin" /> : <Upload />}
            {loading ? messages.opening : messages.browse}
          </button>
          {loading ? (
            <button className="secondary" onClick={onCancel}>
              {messages.cancel}
            </button>
          ) : (
            platform.opensPaths && (
              <button className="secondary" onClick={onPath}>
                <FolderOpen />
                {messages.byPath}
              </button>
            )
          )}
        </div>
        <small>MP4 · MOV · WebM · MKV · MP3 · WAV · FLAC · M4A</small>
      </div>
      <p className="local-hint">
        <LaptopMinimal size={16} />
        {messages.local}
      </p>
      {platform.mergeToolUrl && (
        <a className="local-hint" href={platform.mergeToolUrl}>
          {messages.mergeTool}
        </a>
      )}
    </section>
  )
}
