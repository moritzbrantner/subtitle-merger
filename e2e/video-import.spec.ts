import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

import { editFixture, exerciseEffects, exerciseTools, verifyEffects } from './cue-workflow'
import { routeRangeMedia } from './range-media'
import { exerciseStyles } from './style-controls'
import { loadVideoByPath, openVideoPathDialog } from './video-path'

const fixtureFilename = 'acceptance-video.webm'
const fixturePath = fileURLToPath(new URL(`./fixtures/${fixtureFilename}`, import.meta.url))

const loadedVideo = {
  loadId: 'load-1',
  video: {
    id: 'video-1',
    filename: fixtureFilename,
    stem: 'acceptance-video',
    mediaUrl: '/api/test-video',
    mimeType: 'video/webm',
  },
  subtitles: [],
  warnings: [],
}

// These shell tests mock the local API and must not fall through to a missing
// native backend when the generation panel checks first-use capabilities.
test.beforeEach(async ({ page }) => {
  await page.route('**/api/generation-preflight', (route) =>
    route.fulfill({
      json: {
        ready: true,
        cacheDir: '/test-model-cache',
        modelDownloadsAutomatic: true,
        diarizationAvailable: false,
      },
    }),
  )
})

test('opens, validates, and cancels the absolute-path dialog from the keyboard', async ({ page }) => {
  await page.goto('/')

  const fileButton = page.getByRole('button', { name: 'File', exact: true })
  let dialog = await openVideoPathDialog(page)
  const pathInput = dialog.getByRole('textbox', { name: 'Absolute media path' })

  await expect(pathInput).toBeFocused()
  await pathInput.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(fileButton).toBeFocused()

  dialog = await openVideoPathDialog(page)
  await dialog.getByRole('button', { name: 'Load media' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Enter an absolute media path.')

  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(fileButton).toBeFocused()

  // Reopening during the closing animation starts a fresh dialog that stays open.
  await openVideoPathDialog(page)
  await expect(pathInput).toBeFocused()
  await pathInput.press('Escape')
  await page.evaluate(async () => {
    for (const selector of ['[aria-controls="file-menu"]', '#file-menu [role="menuitem"]:nth-child(2)']) {
      const element = document.querySelector<HTMLElement>(selector)!
      element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }))
      element.click()
      await new Promise(requestAnimationFrame)
    }
  })
  await expect(pathInput).toBeFocused()
})

test('loads a Reference Video by absolute path with an observable loading state', async ({ page }) => {
  let releaseLoad: (() => void) | undefined
  const pendingLoad = new Promise<void>((resolve) => {
    releaseLoad = resolve
  })

  await page.route('**/api/video-loads', async (route) => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().postDataJSON()).toEqual({ path: fixturePath })
    await pendingLoad
    await route.fulfill({ contentType: 'application/json', json: loadedVideo })
  })
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.goto('/')

  const dialog = await openVideoPathDialog(page)
  await dialog.getByRole('textbox', { name: 'Absolute media path' }).fill(fixturePath)
  const loadButton = dialog.getByRole('button', { name: 'Load media' })
  await loadButton.click()

  await expect(dialog.getByRole('button', { name: 'Opening…' })).toBeDisabled()
  releaseLoad?.()

  await expect(dialog).toHaveCount(0)
  const timelineCanvas = page.locator("[data-slot='timeline-workbench-canvas']")
  const referenceVideo = page.getByTestId('reference-video')
  const referenceAudioClip = timelineCanvas
    .locator('[data-slot="timeline-editor-clip"]')
    .and(page.getByRole('button', { name: fixtureFilename, exact: true }))
  await expect(referenceVideo).toBeVisible()
  await expect(page.getByRole('heading', { name: fixtureFilename })).toBeVisible()
  await expect(referenceAudioClip).toBeVisible()
  await expect(referenceAudioClip.locator('[data-slot="timeline-media-audio-waveform"]')).toBeVisible()
  await expect(page.locator("[data-slot='timeline-workbench-assets']")).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Generate subtitles', exact: true })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Subtitles', exact: true })).toBeDisabled()

  expect(
    await referenceVideo.evaluate((video) => ({
      controls: (video as HTMLVideoElement).controls,
      loop: (video as HTMLVideoElement).loop,
    })),
  ).toEqual({ controls: false, loop: false })

  await page.getByRole('button', { name: 'Jump to end' }).click()
  await expect
    .poll(() => referenceVideo.evaluate((video) => (video as HTMLVideoElement).currentTime))
    .toBeGreaterThan(1.5)

  await page.getByRole('button', { name: 'Jump to start' }).click()
  await expect
    .poll(() => referenceVideo.evaluate((video) => (video as HTMLVideoElement).currentTime))
    .toBeLessThan(0.1)

  const shuttleForward = page.getByRole('button', { name: 'Shuttle forward' })
  await shuttleForward.click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect
    .poll(() => referenceVideo.evaluate((video) => (video as HTMLVideoElement).paused))
    .toBe(false)

  await shuttleForward.click()
  await expect
    .poll(() => referenceVideo.evaluate((video) => (video as HTMLVideoElement).playbackRate))
    .toBe(2)

  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect
    .poll(() => referenceVideo.evaluate((video) => (video as HTMLVideoElement).paused))
    .toBe(true)

  const loopButton = page.getByRole('button', { name: 'Loop' })
  await loopButton.click()
  await expect(loopButton).toHaveAttribute('aria-pressed', 'true')
  expect(await referenceVideo.evaluate((video) => (video as HTMLVideoElement).loop)).toBe(false)
})

test('keeps the previous subtitle session when a later API or metadata load fails', async ({
  page,
}) => {
  page.on('dialog', (dialog) => dialog.accept())
  const firstPath = '/fixtures/working-video.webm'
  const missingPath = '/fixtures/missing-video.webm'
  const brokenMetadataPath = '/fixtures/broken-metadata.webm'

  await page.route('**/api/video-loads', async (route) => {
    const request = route.request().postDataJSON() as { path: string }

    if (request.path === missingPath) {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        json: { error: 'Video path does not exist.' },
      })
      return
    }

    if (request.path === brokenMetadataPath) {
      await route.fulfill({
        contentType: 'application/json',
        json: {
          ...loadedVideo,
          video: {
            ...loadedVideo.video,
            id: 'video-broken-metadata',
            filename: 'broken-metadata.webm',
            mediaUrl: '/api/broken-metadata-video',
          },
        },
      })
      return
    }

    expect(request).toEqual({ path: firstPath })
    await route.fulfill({
      contentType: 'application/json',
      json: {
        ...loadedVideo,
        subtitles: [
          {
            id: 'subtitle-1',
            filename: 'working-video.en.srt',
            infixTitle: 'English',
            mediaUrl: '/api/test-subtitle-media',
            textUrl: '/api/test-subtitle-text',
            format: 'srt',
            mimeType: 'application/x-subrip',
          },
        ],
      },
    })
  })
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.route('**/api/broken-metadata-video', async (route) => {
    await route.fulfill({ status: 404, body: 'missing video' })
  })
  await page.route('**/api/test-subtitle-text', async (route) => {
    await route.fulfill({
      contentType: 'application/x-subrip',
      body: '1\n00:00:01,000 --> 00:00:03,000\nOgres are like onions.\n',
    })
  })

  await page.goto('/')
  await loadVideoByPath(page, firstPath)

  const englishTrack = page
    .locator("[data-slot='timeline-workbench-canvas']")
    .locator("[data-slot='timeline-editor-track-header']")
    .and(page.getByRole('button', { name: 'English', exact: true }))
  await expect(page.getByRole('heading', { name: fixtureFilename })).toBeVisible()
  await expect(englishTrack).toBeVisible()

  let dialog = await openVideoPathDialog(page)
  await dialog.getByRole('textbox', { name: 'Absolute media path' }).fill(missingPath)
  await dialog.getByRole('button', { name: 'Load media' }).click()

  await expect(dialog.getByRole('alert')).toHaveText('Video path does not exist.')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: fixtureFilename })).toBeVisible()
  await expect(englishTrack).toBeVisible()

  dialog = await openVideoPathDialog(page)
  await dialog.getByRole('textbox', { name: 'Absolute media path' }).fill(brokenMetadataPath)
  await dialog.getByRole('button', { name: 'Load media' }).click()

  await expect(dialog.getByRole('alert')).toHaveText('Could not load this media.')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: fixtureFilename })).toBeVisible()
  await expect(englishTrack).toBeVisible()
})

test('drop, step one frame, mark and undo a manual cue, then export its exact timing', async ({
  page,
}) => {
  const bytes = await readFile(fixturePath)
  await page.route('**/api/media-imports?*', async (route) => {
    expect(new URL(route.request().url()).searchParams.get('filename')).toBe('Scene 1.webm')
    expect(route.request().postDataBuffer()?.equals(bytes)).toBe(true)
    await route.fulfill({
      json: {
        ...loadedVideo,
        video: { ...loadedVideo.video, filename: 'Scene 1.webm', frameRate: 24 },
      },
    })
  })
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.goto('/')
  const dataTransfer = await page.evaluateHandle((data) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([new Uint8Array(data)], 'Scene 1.webm', { type: 'video/webm' }))
    return transfer
  }, Array.from(bytes))
  await page.getByRole('main').dispatchEvent('drop', { dataTransfer })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('Generate subtitles')).toBeEnabled()
  const panel = page.getByRole('complementary', { name: 'Subtitles' })
  const before = (await panel.boundingBox())!.width
  await page.getByRole('separator', { name: 'Subtitles', exact: true }).press('ArrowLeft')
  await expect.poll(async () => (await panel.boundingBox())!.width).toBeGreaterThan(before)
  await button('Start manually').click()
  await page.getByRole('textbox', { name: 'Subtitle text' }).fill('Scene one')
  const position = page.getByRole('textbox', { name: 'Playback position' })
  await position.fill('00:00.500')
  await position.press('Enter')
  await button('Step forward').click()
  await expect(position).toHaveValue('00:00.542')
  await button('Set start at playhead').click()
  const start = page.getByRole('textbox', { name: 'Start time' })
  await expect(start).toHaveValue('00:00.542')
  await button('Undo').click()
  await expect(start).toHaveValue('00:00.000')
  await button('Redo').click()
  await expect(start).toHaveValue('00:00.542')
  const end = page.getByRole('textbox', { name: 'End time' })
  await end.fill('00:00.111')
  await end.press('Enter')
  await expect(end).toHaveAttribute('aria-invalid', 'true')
  await end.fill('00:01.754')
  await end.press('Enter')
  await button('Export').click()
  const pending = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Export', exact: true }).click()
  expect(await readFile(await (await pending).path(), 'utf8')).toContain(
    '00:00:00,542 --> 00:00:01,754\nScene one',
  )
})

test('keeps the waveform and both subtitle lanes in view at laptop size', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.route('**/api/video-loads', (route) => route.fulfill({ json: loadedVideo }))
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.goto('/')
  await loadVideoByPath(page, fixturePath)
  await page.locator('[data-slot="timeline-media-audio-waveform"]').waitFor()
  await page
    .getByLabel('Import subtitles', { exact: true })
    .and(page.locator('input'))
    .setInputFiles(
      ['en', 'de'].map((language) =>
        fileURLToPath(new URL('./fixtures/pages-editor.' + language + '.srt', import.meta.url)),
      ),
    )
  const clips = page.locator('[data-slot="timeline-editor-clip"]')
  await expect(clips).toHaveCount(3)
  for (const clip of await clips.all()) {
    await expect(clip).toBeInViewport({ ratio: 0.99 })
  }
  await page.getByLabel('Preview subtitles').selectOption('active')
  await expect(page.getByTestId('subtitle-preview-cue')).toHaveCount(1)
  await page.getByLabel('Preview subtitles').selectOption('off')
  await expect(page.getByTestId('subtitle-preview-cue')).toHaveCount(0)
})

test('configures one transcription with two translations and corrects speaker labels', async ({
  page,
}) => {
  await page.route('**/api/generation-preflight', (route) =>
    route.fulfill({
      json: {
        ready: true,
        cacheDir: '/cache',
        modelDownloadsAutomatic: true,
        diarizationAvailable: true,
      },
    }),
  )
  await page.route('**/api/video-loads', (route) => route.fulfill({ json: loadedVideo }))
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.route('**/api/subtitle-sessions', (route) =>
    route.fulfill({ json: { sessionId: 'session' } }),
  )
  const track = (language: string) => ({
    language,
    pivoted: false,
    cues: [
      { startMs: 0, endMs: 500, actor: 'speaker_0', text: language },
      { startMs: 500, endMs: 1000, actor: 'speaker_0', text: language },
    ],
  })
  await page.route('**/api/subtitle-jobs', async (route) => {
    const body = route.request().postData() ?? ''
    for (const [field, value] of Object.entries({
      model: 'base',
      alignment: 'false',
      diarize: 'true',
      speakerCount: '2',
      sourceLanguage: 'en',
    })) {
      expect(body).toContain(`name="${field}"\r\n\r\n${value}\r\n`)
    }
    expect([...body.matchAll(/name="targetLanguage"\r\n\r\n(\w+)/g)].map((match) => match[1])).toEqual([
      'de',
      'fr',
    ])
    await route.fulfill({
      json: {
        jobId: 'job',
        sessionId: 'session',
        state: 'completed',
        phase: 'completed',
        progress: 100,
        message: 'Generated',
        sourceTrack: track('en'),
        translationTrack: track('de'),
        additionalTranslationTracks: [track('fr')],
      },
    })
  })
  await page.goto('/')
  await loadVideoByPath(page, fixturePath)
  const select = (name: string) => page.getByRole('combobox', { name, exact: true })
  await select('Model').selectOption('base')
  await select('Spoken language').selectOption('en')
  await page.getByLabel('Word alignment').uncheck()
  await page.getByLabel('Identify speakers').check()
  await select('Speaker count').selectOption('2')
  await select('Translate to').selectOption('it')
  await select('Translate to').selectOption('de')
  await page.getByRole('button', { name: 'Remove Italian' }).click()
  await select('Translate to').selectOption('fr')
  await page.getByRole('button', { name: 'Generate subtitles' }).click()
  await expect(select('Track').locator('option')).toHaveCount(3)
  await select('Track').selectOption({ index: 2 })
  await expect(page.getByLabel('Subtitle text').first()).toHaveValue('fr')
  await page.getByRole('button', { name: 'Speaker index' }).click()
  const name = page.getByLabel('Rename speaker speaker_0')
  await name.fill('Host')
  await name.press('Enter')
  await expect(select('Speaker').first()).toHaveValue('Host')
  await expect(select('Speaker').last()).toHaveValue('Host')
  await select('Speaker').last().fill('Guest')
  await select('Speaker').last().press('Enter')
  await expect(page.getByLabel('Rename speaker Guest')).toBeVisible()
  await select('Track').selectOption({ index: 0 })
  await expect(select('Speaker').first()).toHaveValue('speaker_0')
})

test('keeps short cues compact, wraps long edits, and preserves cue numbers during search', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1660, height: 990 })
  await page.route('**/api/video-loads', (route) => route.fulfill({ json: loadedVideo }))
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.goto('/')
  await loadVideoByPath(page, fixturePath)
  const picking = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import subtitles', exact: true }).click()
  const picker = await picking
  await picker.setFiles({
    name: 'lines.srt',
    mimeType: 'application/x-subrip',
    buffer: Buffer.from(
      '1\n00:00:00,000 --> 00:00:00,500\nFirst\n\n2\n00:00:00,500 --> 00:00:01,000\nSecond\n',
    ),
  })
  const panel = page.getByRole('complementary', { name: 'Subtitles' })
  const rows = panel.getByRole('article')
  await expect(rows).toHaveCount(2)
  const divider = page.getByRole('separator', { name: 'Subtitles' })
  const bounds = await divider.boundingBox()
  if (!bounds) throw new Error('Missing panel divider')
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 40)
  await page.mouse.down()
  await page.mouse.move(450, bounds.y + 40, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await panel.boundingBox())!.width).toBeGreaterThan(1100)

  const speaker = panel.getByRole('combobox', { name: 'Speaker', exact: true })
  await expect(speaker).toHaveCount(0)
  const index = panel.getByRole('button', { name: 'Speaker index' })
  await index.click()
  await speaker.first().fill('Alex')
  await speaker.first().press('Enter')
  await index.click()
  await expect(speaker.first()).toHaveValue('Alex')
  const rowHeight = () => rows.first().evaluate((row) => row.getBoundingClientRect().height)
  expect(await rowHeight()).toBeLessThanOrEqual(36)
  const second = rows.last()
  const remove = second.getByRole('button', { name: 'Delete cue' })
  await page.mouse.move(5, 5)
  await expect(remove).toHaveCSS('opacity', '0')
  await second.hover()
  await expect(remove).toHaveCSS('opacity', '1')
  const find = panel.getByRole('searchbox')
  await find.fill('second')
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByRole('button', { name: 'Jump to cue' })).toHaveText('2')
  await find.clear()
  const text = rows.first().getByRole('textbox', { name: 'Subtitle text' })
  await text.fill('First line\nSecond line\nThird line')
  expect(await rowHeight()).toBeGreaterThan(54)
  await page.setViewportSize({ width: 375, height: 844 })
  await text.fill('A longer line that wraps into several lines on a phone. '.repeat(3))
  await expect
    .poll(() => text.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeLessThanOrEqual(1)
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await text.fill('Short')
  expect(await rowHeight()).toBeLessThanOrEqual(58)
})

test('shares history across typing, track creation, speakers and timeline actions', async ({
  page,
}) => {
  await page.route('**/api/video-loads', (route) => route.fulfill({ json: loadedVideo }))
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.goto('/')
  await loadVideoByPath(page, fixturePath)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const text = page.getByRole('textbox', { name: 'Subtitle text', exact: true })
  await button('Start manually').click()
  await text.pressSequentially('First draft')
  await text.press('Control+z')
  await expect(text).toHaveValue('')
  await text.press('Control+Shift+z')
  await expect(text).toHaveValue('First draft')
  await button('Undo').click()
  await expect(text).toHaveValue('')
  await button('Undo').click()
  await expect(text).toHaveCount(0)
  await expect(button('Undo')).toBeDisabled()
  await button('Redo').click()
  await expect(text).toHaveValue('')
  await page.keyboard.press('Control+y')
  await expect(text).toHaveValue('First draft')
  await button('Speaker index').click()
  const actor = page.getByRole('combobox', { name: 'Speaker', exact: true })
  await actor.fill('Alex')
  await actor.press('Enter')
  await button('Speaker index').click()
  const timeline = page.locator('[data-slot="timeline-editor"]')
  await timeline.focus()
  await timeline.press('Delete')
  await expect(text).toHaveCount(0)
  await timeline.press('Control+z')
  await expect(actor).toHaveValue('Alex')
  await page.keyboard.press('Meta+z')
  await expect(actor).toHaveCount(0)
  await expect(text).toHaveValue('First draft')
  await text.fill('Replacement')
  await expect(button('Redo')).toBeDisabled()
  await page.keyboard.press('Control+y')
  await expect(text).toHaveValue('Replacement')
  await expect(page.locator('[data-slot="timeline-media-audio-waveform"]')).toBeVisible()
})

test('master style and cue overrides survive undo, export and ASS reimport', async ({ page }) => {
  await page.route('**/api/video-loads', (route) => route.fulfill({ json: loadedVideo }))
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.goto('/')
  await loadVideoByPath(page, fixturePath)
  await expect(page.getByTestId('reference-video-stage')).toBeVisible()
  const upload = page.getByLabel('Import subtitles', { exact: true }).and(page.locator('input'))
  await upload.setInputFiles({
    name: 'voices.srt',
    mimeType: 'application/x-subrip',
    buffer: Buffer.from(
      '1\n00:00:00,000 --> 00:00:01,000\nFirst\n\n2\n00:00:00,300 --> 00:00:01,500\nSecond\n',
    ),
  })
  const position = page.getByRole('textbox', { name: 'Playback position' })
  await position.fill('00:00.500')
  await position.press('Enter')
  const preview = page.getByTestId('subtitle-preview-cue')
  await expect(preview).toHaveCount(2)
  await exerciseStyles(
    page,
    preview.filter({ hasText: 'Second' }),
    preview.filter({ hasText: 'First' }),
  )
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('radio', { name: 'ASS', exact: true }).check()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Export', exact: true }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.ass$/)
  const ass = await readFile(await file.path(), 'utf8')
  expect(ass).toContain('Style: Default,Georgia,72,')
  expect(ass).toContain('0:00:00.00,0:00:01.00,Default,,0,0,0,,First')
  expect(ass).toContain('0:00:00.30,0:00:01.50,Default,,0,0,0,,{\\b0}Second')
  await page.reload()
  await loadVideoByPath(page, fixturePath)
  await expect(page.getByTestId('reference-video-stage')).toBeVisible()
  await upload.setInputFiles({ name: 'voices.ass', mimeType: 'text/x-ssa', buffer: Buffer.from(ass) })
  await expect(preview.first()).toHaveCSS('font-weight', '700')
  await position.fill('00:00.500')
  await position.press('Enter')
  await expect(preview.filter({ hasText: 'Second' })).toHaveCSS('font-weight', '400')
  await page.getByRole('button', { name: 'Subtitle style' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Font size' })).toHaveValue('72')
  await page.getByLabel('Font', { exact: true }).selectOption('Verdana')
  await expect(preview.nth(1)).toHaveCSS('font-family', 'Verdana')
})

test('edit tools navigate, replace, trim overlaps, shift and split at the text cursor', async ({
  page,
}) => {
  await page.route('**/api/video-loads', (route) => route.fulfill({ json: loadedVideo }))
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.goto('/')
  await loadVideoByPath(page, fixturePath)
  await expect(page.getByTestId('reference-video-stage')).toBeVisible()
  await page
    .getByLabel('Import subtitles', { exact: true })
    .and(page.locator('input'))
    .setInputFiles(editFixture)
  const text = page.getByRole('textbox', { name: 'Subtitle text', exact: true })
  await exerciseTools(page, text.first(), text.nth(1), false)
  const position = page.getByRole('textbox', { name: 'Playback position' })
  await position.fill('00:00.700')
  await position.press('Enter')
  await text.first().focus()
  await text.first().evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(7, 7))
  await page.getByRole('button', { name: 'Split at playhead' }).click()
  await expect(text).toHaveCount(3)
  await expect(text.first()).toHaveValue('Goodbye')
  await expect(text.nth(1)).toHaveValue('world')
  await text.first().focus()
  await text.first().press('Control+Shift+Enter')
  await expect(text).toHaveCount(2)
  await expect(text.first()).toHaveValue('Goodbye\nworld')
  await page.keyboard.press('Control+z')
  await expect(text).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(text.first()).toHaveValue('Goodbye world')
})

test('cue effects preview and export timed karaoke, fade and motion in ASS', async ({ page }) => {
  await page.route('**/api/video-loads', (route) => route.fulfill({ json: loadedVideo }))
  await routeRangeMedia(page, '**/api/test-video', fixturePath, 'video/webm')
  await page.goto('/')
  await loadVideoByPath(page, fixturePath)
  await expect(page.getByTestId('reference-video-stage')).toBeVisible()
  await page
    .getByLabel('Import subtitles', { exact: true })
    .and(page.locator('input'))
    .setInputFiles(editFixture)
  await exerciseEffects(page, page.getByTestId('subtitle-preview-cue').first())
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('radio', { name: 'ASS', exact: true }).check()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Export', exact: true }).click()
  verifyEffects(await readFile(await (await download).path(), 'utf8'))
})
