import type { Page } from '@playwright/test'

export async function openVideoPathDialog(page: Page) {
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Open by path…' }).click()

  return page.getByRole('dialog', { name: 'Load media by absolute path' })
}

export async function loadVideoByPath(page: Page, path: string) {
  const dialog = await openVideoPathDialog(page)
  await dialog.getByRole('textbox', { name: 'Absolute media path' }).fill(path)
  await dialog.getByRole('button', { name: 'Load media' }).click()
  return dialog
}
