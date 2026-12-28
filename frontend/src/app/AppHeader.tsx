import { ChevronDown, Download, FolderOpen, Globe2, Monitor, Moon, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { appearances, type Appearance } from '../appearance'
import { formatLanguageName, supportedLocales, type AppMessages, type Locale } from '../localization'
import { platform } from '../platform'

type AppHeaderProps = {
  messages: AppMessages
  locale: Locale
  appearance: Appearance
  loaded: boolean
  canExport: boolean
  onBrowse: () => void
  onOpenVideo: () => void
  onOpenExport: () => void
  onLocaleChange: (locale: Locale) => void
  onAppearanceChange: (appearance: Appearance) => void
}

export function AppHeader({
  messages,
  locale,
  appearance,
  loaded,
  canExport,
  onBrowse,
  onOpenVideo,
  onOpenExport,
  onLocaleChange,
  onAppearanceChange,
}: AppHeaderProps) {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) {
      return
    }
    const dismiss = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])
  const theme = {
    light: { icon: Sun, name: messages.appearanceLight },
    dark: { icon: Moon, name: messages.appearanceDark },
    system: { icon: Monitor, name: messages.appearanceSystem },
  }
  const ThemeIcon = theme[appearance].icon
  return (
    <header className="editor-topbar">
      <h1>
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="32" height="32" />
        {messages.title}
      </h1>
      <nav
        className="menu-bar"
        ref={menu}
        aria-label={messages.mainMenu}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false)
            trigger.current?.focus()
          }
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setOpen(false)
          }
        }}
      >
        <button
          ref={trigger}
          aria-expanded={open}
          aria-controls="file-menu"
          aria-haspopup="menu"
          onClick={() => setOpen(!open)}
        >
          {messages.file}
          <ChevronDown size={14} />
        </button>
        {open && (
          <div className="menu-items" id="file-menu" role="menu" onClick={() => setOpen(false)}>
            <button role="menuitem" onClick={onBrowse}>
              {messages.browse}
              <kbd>Ctrl O</kbd>
            </button>
            {platform.opensPaths && (
              <button role="menuitem" onClick={onOpenVideo}>
                {messages.openVideo}
              </button>
            )}
            <button role="menuitem" disabled={!canExport} onClick={onOpenExport}>
              {messages.exportSubtitles}
            </button>
          </div>
        )}
      </nav>
      <div className="editor-preferences">
        <label className="preference-select" title={messages.language}>
          <Globe2 size={16} />
          {locale.toUpperCase()}
          <ChevronDown size={13} />
          <select
            aria-label={messages.language}
            value={locale}
            onChange={(event) => onLocaleChange(event.target.value as Locale)}
          >
            {supportedLocales.map((code) => (
              <option key={code} value={code}>
                {formatLanguageName(code, code)}
              </option>
            ))}
          </select>
        </label>
        <label className="preference-select" title={messages.appearance}>
          <ThemeIcon size={17} />
          <select
            aria-label={messages.appearance}
            value={appearance}
            onChange={(event) => onAppearanceChange(event.target.value as Appearance)}
          >
            {appearances.map((value) => (
              <option key={value} value={value}>
                {theme[value].name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {loaded && (
        <>
          <button
            className="secondary replace-button"
            aria-label={messages.browse}
            title={messages.browse}
            onClick={onBrowse}
          >
            <FolderOpen />
          </button>
          <button className="primary" disabled={!canExport} onClick={onOpenExport}>
            <Download />
            {messages.export}
          </button>
        </>
      )}
    </header>
  )
}
