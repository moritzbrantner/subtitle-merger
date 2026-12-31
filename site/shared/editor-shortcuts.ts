export type HistoryDirection = 'undo' | 'redo'

// A draft belongs to its input until commit. Live fields opt into document history.
export function historyShortcut(event: KeyboardEvent): HistoryDirection | undefined {
  if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey))
    return
  const target = event.target
  if (target instanceof Element) {
    if (target.closest('dialog, [role="dialog"], [role="alertdialog"]')) return
    if (
      target.closest(
        'input:not([type="checkbox"], [type="color"], [type="range"], [type="radio"]), textarea, [contenteditable="true"]',
      ) &&
      !target.closest('[data-live-edit]')
    )
      return
  }
  const key = event.key.toLowerCase()
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (key === 'y' && !event.shiftKey) return 'redo'
}
