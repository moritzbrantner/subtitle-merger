import { useState } from 'react'

/**
 * A key that changes whenever the dialog opens. A dialog reopened during its closing animation would
 * otherwise still react to the click that reopened it, as a click outside, and close again.
 */
export function useDialogKey(open: boolean) {
  const [state, setState] = useState({ open, key: 0 })
  if (state.open !== open) {
    setState({ open, key: state.key + Number(open) })
  }
  return state.key
}

/** Returns the focus to the File menu, which opened the dialog that is now closing. */
export function restoreFileMenuFocus(event: Event) {
  const fileButton = window.document.querySelector<HTMLElement>('button[aria-controls="file-menu"]')
  if (!fileButton) {
    return
  }

  event.preventDefault()
  // The dialog reports its closing late. Leave the focus alone when the user has already moved on.
  if (window.document.activeElement === window.document.body) {
    fileButton.focus()
  }
}
