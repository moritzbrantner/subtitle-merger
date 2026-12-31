import { expect, test, type ConsoleMessage, type Response } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { loadVideoByPath } from './video-path'

const fixtureFilename = 'acceptance-video.webm'
const fixturePath = fileURLToPath(new URL(`./fixtures/${fixtureFilename}`, import.meta.url))

const queuedJob = {
  jobId: 'job-1',
  sessionId: 'session-1',
  state: 'queued',
  phase: 'queued',
  progress: 0,
  message: 'subtitle generation queued',
  sourceTrack: null,
  translationTrack: null,
}

const completedJob = {
  jobId: 'job-1',
  sessionId: 'session-1',
  state: 'completed',
  phase: 'completed',
  progress: 100,
  message: 'source subtitles generated',
  sourceTrack: {
    language: 'en',
    pivoted: false,
    cues: [
      {
        startMs: 0,
        endMs: 1_500,
        text: 'Generated subtitle',
      },
    ],
  },
  translationTrack: null,
}

async function describeConsoleMessage(message: ConsoleMessage): Promise<string> {
  const values = await Promise.all(
    message.args().map(async (argument) => {
      try {
        return await argument.evaluate((value) => {
          if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ''}`
          if (typeof value === 'string') return value
          try {
            return JSON.stringify(value)
          } catch {
            return String(value)
          }
        })
      } catch {
        return message.text()
      }
    }),
  )
  return values.filter(Boolean).join(' ') || message.text() || '<empty console error>'
}

async function describeErrorResponse(response: Response): Promise<string> {
  let body = '<body unavailable>'
  try {
    body = (await response.text()).slice(0, 4_000)
  } catch {
    // Some response bodies are not retained by the browser. The status and URL are still useful.
  }
  return `${response.status()} ${response.url()}\n${body}`
}

test('opens, generates, edits and exports subtitles through the application shell', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleErrors: Promise<string>[] = []
  const failedRequests: string[] = []
  const errorResponses: Promise<string>[] = []

  page.on('pageerror', (error) => pageErrors.push(error.stack ?? error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(describeConsoleMessage(message))
  })
  page.on('requestfailed', (request) => {
    const url = request.url()
    if (!url.includes('/api/subtitle-jobs/job-1/events')) {
      failedRequests.push(`${url}: ${request.failure()?.errorText ?? 'unknown'}`)
    }
  })
  page.on('response', (response) => {
    if (response.status() >= 400) errorResponses.push(describeErrorResponse(response))
  })

  await page.route('**/api/generation-preflight', (route) => route.fulfill({
    json: { ready: true, cacheDir: '/empty-model-cache', modelDownloadsAutomatic: true, diarizationAvailable: false },
  }))
  await page.route('**/api/video-loads', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ path: fixturePath })
    await route.fulfill({
      contentType: 'application/json',
      json: {
        loadId: 'load-acceptance',
        video: {
          id: 'video-acceptance',
          filename: fixtureFilename,
          stem: 'acceptance-video',
          mediaUrl: '/api/acceptance-video',
          mimeType: 'video/webm',
        },
        subtitles: [],
        warnings: [],
      },
    })
  })
  await page.route('**/api/acceptance-video', async (route) => {
    await route.fulfill({ contentType: 'video/webm', path: fixturePath })
  })
  await page.route('**/api/subtitle-sessions', async (route) => {
    await route.fulfill({ contentType: 'application/json', json: { sessionId: 'session-1' } })
  })
  await page.route('**/api/subtitle-jobs', async (route) => {
    expect(route.request().method()).toBe('POST')
    const body = route.request().postData() ?? ''
    expect(body).toContain('name="mediaId"')
    expect(body).toContain('name="sourceLanguage"')
    expect(body).not.toContain('filename=')
    await route.fulfill({ contentType: 'application/json', json: queuedJob })
  })
  await page.route('**/api/subtitle-jobs/job-1/events', async (route) => {
    await route.abort('connectionrefused')
  })
  let finishGeneration = false
  await page.route('**/api/subtitle-jobs/job-1', async (route) => {
    expect(route.request().method()).toBe('GET')
    await route.fulfill({
      contentType: 'application/json',
      json: finishGeneration ? completedJob : { ...queuedJob, state: 'running', phase: 'downloadingModels' },
    })
  })

  await page.goto('/')

  const fileButton = page.getByRole('button', { name: 'File', exact: true })
  try {
    await expect(fileButton).toBeVisible({ timeout: 5_000 })
  } catch {
    const [resolvedConsoleErrors, resolvedErrorResponses] = await Promise.all([
      Promise.all(consoleErrors),
      Promise.all(errorResponses),
    ])
    const body = await page.locator('body').innerHTML().catch(() => '<body unavailable>')
    throw new Error(
      [
        'Application did not render its File menu.',
        `Page errors:\n${pageErrors.join('\n\n') || '<none>'}`,
        `Console errors:\n${resolvedConsoleErrors.join('\n\n') || '<none>'}`,
        `Failed requests:\n${failedRequests.join('\n') || '<none>'}`,
        `HTTP error responses:\n${resolvedErrorResponses.join('\n\n') || '<none>'}`,
        `Body:\n${body}`,
      ].join('\n\n'),
    )
  }

  await loadVideoByPath(page, fixturePath)

  await expect(page.getByTestId('reference-video')).toBeVisible()
  await expect(page.getByRole('heading', { name: fixtureFilename })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Transcription settings' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Identify speakers' })).toHaveCount(0)
  await page.getByText(/Missing AI models download automatically/).click()
  await expect(page.getByText('Speaker identification is not included in this build.')).toBeVisible()
  await expect(page.getByText(/Missing AI models download automatically/)).toBeVisible()
  await page.getByRole('combobox', { name: 'Spoken language' }).selectOption('en')

  const referenceAudioClip = page
    .locator('[data-slot="timeline-editor-clip"]')
    .and(page.getByRole('button', { name: fixtureFilename, exact: true }))
  await expect(referenceAudioClip).toBeVisible()
  await expect(referenceAudioClip.locator('[data-slot="timeline-media-audio-waveform"]')).toBeVisible()
  await expect(referenceAudioClip.locator('[data-slot="timeline-media-audio-waveform-bar"]').first()).toBeVisible()

  await page.getByRole('button', { name: 'Generate subtitles', exact: true }).click()
  await expect(page.locator('.generation-panel').getByRole('status')).toContainText('Downloading required models')
  await expect(page.getByRole('heading', { name: 'Subtitle generation is running…' })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Transcribing' })).toBeVisible()
  finishGeneration = true

  const subtitleClip = page
    .locator('[data-slot="timeline-editor-clip"]')
    .and(page.getByRole('button', { name: 'Subtitles — EN', exact: true }))
  await expect(subtitleClip).toBeVisible()
  await expect(page.getByRole('button', { name: 'Transcribe', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Generate subtitles', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Subtitles', exact: true }).click()
  const subtitlePreviewCue = page
    .getByTestId('subtitle-preview-cue')
    .filter({ hasText: 'Generated subtitle' })
  await expect(subtitlePreviewCue).toBeVisible()

  const videoBox = await page.getByTestId('reference-video').boundingBox()
  const overlayFrameBox = await page.getByTestId('reference-video-frame').boundingBox()
  expect(videoBox).not.toBeNull()
  expect(overlayFrameBox).not.toBeNull()
  expect(Math.abs(videoBox!.x - overlayFrameBox!.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(videoBox!.y - overlayFrameBox!.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(videoBox!.width - overlayFrameBox!.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(videoBox!.height - overlayFrameBox!.height)).toBeLessThanOrEqual(1)

  const timeline = page.locator('[data-slot="timeline-editor"]')
  await timeline.focus()
  await timeline.press('Delete')
  await expect(subtitleClip).toHaveCount(0)
  await expect(page.getByTestId('subtitle-preview-cue')).toHaveCount(0)
  await expect(referenceAudioClip).toBeVisible()
  await timeline.press('Control+z')
  await expect(subtitleClip).toBeVisible()
  await expect(subtitlePreviewCue).toBeVisible()
  await expect(referenceAudioClip).toBeVisible()

  if (process.env['CAPTURE_UI_SCREENSHOT'] === '1') {
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/ui-consumer-convergence.png', fullPage: true })
  }

  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Export subtitles…' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Track' })).toHaveValue(/subtitle-/)

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadPromise
  const downloadPath = await download.path()
  expect(download.suggestedFilename()).toBe('acceptance-video.en.srt')
  expect(downloadPath).not.toBeNull()
  const exported = await readFile(downloadPath!, 'utf8')
  expect(exported).toContain('00:00:00,000 --> 00:00:01,500')
  expect(exported).toContain('Generated subtitle')
})
