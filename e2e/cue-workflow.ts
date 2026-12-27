import { expect, type Page, type Locator } from '@playwright/test'

export const editFixture = {
  name: 'timing.srt',
  mimeType: 'application/x-subrip',
  buffer: Buffer.from(
    '1\n00:00:00,000 --> 00:00:01,600\nHello world\n\n2\n00:00:01,400 --> 00:00:01,900\nHello again\n',
  ),
}

export async function exerciseTools(page: Page, first: Locator, second: Locator, browser: boolean) {
  await page.getByRole('button', { name: 'Edit cues', exact: true }).click()
  const tools = page.getByRole('group', { name: 'Edit cues' })
  const find = page.getByRole('searchbox', { name: browser ? 'Find text' : 'Find subtitles' })
  await find.fill('hello')
  await tools.getByLabel('Replace with').fill('Goodbye')
  await tools.getByRole('button', { name: 'Replace all (2)' }).click()
  await find.clear()
  await expect(first).toHaveValue('Goodbye world')
  await expect(second).toHaveValue('Goodbye again')
  const undo = page.getByRole('button', { name: browser ? 'Undo edit' : 'Undo', exact: true })
  await undo.click()
  await expect(first).toHaveValue('Hello world')
  await expect(second).toHaveValue('Hello again')
  await page.keyboard.press('Control+y')
  await expect(first).toHaveValue('Goodbye world')
  const jump = tools.getByLabel('Go to cue')
  await tools.getByRole('button', { name: 'Next cue' }).click()
  await expect(jump).toHaveValue('2')
  await tools.getByRole('button', { name: 'Previous cue' }).click()
  await expect(jump).toHaveValue('1')
  const fix = tools.getByRole('button', { name: 'Fix overlaps (1)' })
  await fix.click()
  await expect(tools.getByRole('button', { name: 'Fix overlaps (0)' })).toBeDisabled()
  await undo.click()
  await expect(fix).toBeEnabled()
  await tools.getByRole('button', { name: 'Shift track', exact: true }).click()
  const start = browser
    ? page.getByLabel(/Cue 1 start milliseconds/)
    : page.getByRole('textbox', { name: 'Start time' }).first()
  await expect(start).toHaveValue(browser ? '100' : '00:00.100')
  await undo.click()
  await expect(start).toHaveValue(browser ? '0' : '00:00.000')
}

export async function exerciseEffects(page: Page, preview: Locator) {
  await page.getByRole('button', { name: 'Cue effects' }).click()
  const panel = page.getByRole('group', { name: 'Cue effects' })
  await panel.getByLabel('Karaoke').selectOption('kf')
  await panel.getByLabel('Movement').check()
  await panel.getByRole('slider', { name: 'Scrub cue' }).fill('0')
  const fade = panel.getByLabel('Fade in (ms)')
  await fade.fill('400')
  await fade.press('Enter')
  await expect(fade).toHaveValue('400')
  await expect(preview).toHaveCSS('opacity', '0')
  await page.keyboard.press('Control+z')
  await expect(fade).toHaveValue('0')
  await page.keyboard.press('Control+Shift+z')
  await expect(fade).toHaveValue('400')
  const part = panel.getByLabel('Word duration 1 (ms)')
  await part.fill('600')
  await part.press('Enter')
  const slider = panel.getByRole('slider', { name: 'Scrub cue' })
  await slider.fill('200')
  await expect(preview).toHaveCSS('opacity', '0.5')
  await expect(preview.locator('[data-karaoke=active]')).toHaveText('Hello')
  await slider.fill('900')
  await expect(preview.locator('[data-karaoke=active]')).toHaveText('world')
  await expect(preview.locator('[data-karaoke=done]')).toHaveText('Hello')
}

export function verifyEffects(ass: string) {
  expect(ass).toContain('\\move(480,918,1440,918)')
  expect(ass).toContain('\\fad(400,0)')
  expect(ass).toContain('{\\kf60}Hello {\\kf80}world')
}
