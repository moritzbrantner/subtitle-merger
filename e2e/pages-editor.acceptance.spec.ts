import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))
const video = fixture('acceptance-video.mp4')
const captions = fixture('pages-editor.en.srt')

// Replaces only the Whisper model. Range demuxing, audio decoding and the worker stay real.
const whisperStub = `
const models = ["Tiny", "Base", "Small"].map((name) => ({
  id: "onnx-community/whisper-" + name.toLowerCase(), label: "Whisper " + name, description: name,
}));
export const browserTranscriptionModels = () => models;
export const supportsBrowserTranscription = async () => true;
export const browserTranscriptionCapabilities = () => ({
  runtime: "stub", requiredAcceleration: "webgpu", modelId: models[0].id, models,
  features: { transcription: true, timedSegments: true, decodedAudioAdapter: true },
  fallbacks: { server: false, python: false, cpu: false },
});
export function createBrowserDecodedAudioTranscriptionSession({ modelId, language }) {
  let peak = 0;
  return {
    bufferedSeconds: 0,
    async push(audio) {
      const plane = new Float32Array(audio.numberOfFrames);
      audio.copyTo(plane, { planeIndex: 0, format: "f32-planar" });
      for (const sample of plane) peak = Math.max(peak, Math.abs(sample));
      audio.close();
    },
    async flush() {
      if (peak <= 0.01) throw new Error("No audible samples reached the model.");
      const text = modelId.split("-").pop() + " heard " + language;
      return { language, text, segments: [{ startSeconds: 0.1, endSeconds: 1.2, text }] };
    },
  };
}
`

const translatorStub = () => {
  Object.assign(globalThis, {
    Translator: {
      create: async ({ targetLanguage }: { targetLanguage: string }) => {
        if (targetLanguage === 'fr') throw new Error('French is not installed.')
        return {
          translate: async (text: string) => `${targetLanguage}: ${text}`,
          destroy() {},
        }
      },
    },
  })
}

async function openEditor(page: Page) {
  const backendCalls: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/api/')) backendCalls.push(request.url())
  })
  await page.route('**/vendor/audio-analysis-transcription.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: whisperStub }),
  )
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Subtitle Editor' })).toBeVisible()
  return backendCalls
}

const chooseMedia = (page: Page, path: string) =>
  page.locator('input[type="file"][aria-label="Choose file"]').setInputFiles(path)
const clip = (page: Page, name: string) =>
  page.locator('[data-slot="timeline-editor-clip"]').and(page.getByRole('button', { name, exact: true }))

test('transcribes, translates, edits, undoes and exports without a server', async ({ page }) => {
  await page.addInitScript(translatorStub)
  const backendCalls = await openEditor(page)
  await expect(page.getByRole('button', { name: 'Open by path' })).toHaveCount(0)

  await chooseMedia(page, video)
  await expect(
    clip(page, 'acceptance-video.mp4').locator('[data-slot="timeline-media-audio-waveform-bar"]').first(),
  ).toBeVisible()

  await page.getByRole('combobox', { name: 'Model' }).selectOption('small')
  await page.getByRole('combobox', { name: 'Spoken language' }).selectOption('en')
  await page.getByRole('combobox', { name: 'Translate to' }).selectOption('de')
  await page.getByRole('combobox', { name: 'Translate to' }).selectOption('fr')
  await page.getByRole('button', { name: 'Generate subtitles', exact: true }).click()

  await expect(clip(page, 'Subtitles — EN')).toBeVisible()
  await expect(clip(page, 'Translation — DE')).toBeVisible()
  await expect(clip(page, 'Translation — FR')).toHaveCount(0)
  await expect(page.getByText(/FR: French is not installed/)).toBeVisible()

  const text = page.getByRole('textbox', { name: /Subtitle text/ }).first()
  await expect(text).toHaveValue(/small heard en/)
  const original = await text.inputValue()
  await text.fill('Edited online')
  await text.blur()
  await page.locator('[data-slot="timeline-editor"]').focus()
  await page.keyboard.press('Control+z')
  await expect(text).toHaveValue(original)
  await page.keyboard.press('Control+Shift+z')
  await expect(text).toHaveValue('Edited online')

  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Export', exact: true }).click()
  expect(await readFile((await (await downloading).path())!, 'utf8')).toContain('Edited online')
  expect(backendCalls).toEqual([])
})

test('transcribes audio the range demuxer cannot read', async ({ page }, testInfo) => {
  const audio = testInfo.outputPath('voice.wav')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-vn', audio])
  await openEditor(page)
  await chooseMedia(page, audio)
  await expect(
    clip(page, 'voice.wav').locator('[data-slot="timeline-media-audio-waveform-bar"]').first(),
  ).toBeVisible()
  await page.getByRole('combobox', { name: 'Spoken language' }).selectOption('de')
  await page.getByRole('button', { name: 'Generate subtitles', exact: true }).click()
  await expect(clip(page, 'Subtitles — DE')).toBeVisible()
  await expect(page.getByRole('textbox', { name: /Subtitle text/ }).first()).toHaveValue('base heard de')
})

test('opens subtitles stored inside a video and imports separate files', async ({ page }, testInfo) => {
  const muxed = testInfo.outputPath('with-subtitles.mp4')
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-i', video, '-i', captions,
    '-map', '0', '-map', '1', '-c', 'copy', '-c:s', 'mov_text', muxed,
  ])
  await openEditor(page)
  await chooseMedia(page, captions)
  await expect(page.getByRole('alert')).toContainText('Open the audio or video first')

  await chooseMedia(page, muxed)
  await expect(page.locator('[data-slot="timeline-editor-clip"]')).toHaveCount(2)
  await page
    .locator('input[type="file"][aria-label="Import subtitles"]')
    .setInputFiles(captions)
  await expect(page.locator('[data-slot="timeline-editor-clip"]')).toHaveCount(3)
})

test('keeps the merge tool available beside the editor', async ({ page }) => {
  await openEditor(page)
  await page.getByRole('link', { name: /Merge them into one/ }).click()
  await expect(page.getByRole('heading', { name: 'Merge two subtitle files into one' })).toBeVisible()
  await page.getByRole('button', { name: 'Try two example files' }).click()
  await expect(page.getByText(/^Top to bottom:/)).toBeVisible()
  await page.getByRole('link', { name: 'Open the subtitle editor' }).click()
  await expect(page.getByRole('heading', { name: 'Subtitle Editor' })).toBeVisible()
})
