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
      const segments = [
        { startSeconds: 0.1, endSeconds: 1, text },
        { startSeconds: 1, endSeconds: 1.8, text: "Second line." },
      ];
      return { language, text, segments };
    },
  };
}
export const createBrowserPcmResampler = () => ({ push: ([plane]) => plane, close() {} });
`

// Replaces the Helsinki models. Sentence splitting, batching and pivoting stay real.
const helsinkiStub = `
export async function translateBrowserSegments(segments, { sourceLanguage, targetLanguage }) {
  if (targetLanguage === "fr") throw new Error("French is not reachable.");
  return {
    segments: segments.map(({ id, text }) => ({ id, text: sourceLanguage + ">" + targetLanguage + " " + text })),
  };
}
`

// Replaces the gated download and the speaker models. Storage and speaker assignment stay real.
const pyannoteResourcesStub = `
export async function loadCommunityDiarizationResources({ token }) {
  if (token !== "hf_valid") throw new Error("Check your HF_TOKEN.");
  return { modelId: "stub", files: { "model.bin": new Uint8Array([1, 2, 3]) } };
}
`
const pyannoteCommunityStub = `
export const createBrowserCommunityDiarizationAdapter = () => ({
  async diarize(samples, bundle) {
    if (!samples.length || bundle.files["model.bin"]?.length !== 3) throw new Error("Bad input.");
    return { segments: [{ speaker: "SPEAKER_00", startSeconds: 0, endSeconds: 0.9 }] };
  },
  async dispose() {},
});
`

// Replaces the alignment and token-free speaker models. The CTC alignment, clustering, trimming
// and speaker assignment stay real. Speech is only "recognized" in the second half of each line.
const transformersStub = `
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
  to() { return this; }
}
const model = (run, config = {}) => ({ from_pretrained: async () => Object.assign(run, { config }) });
export const AutoModelForCTC = model(async ({ input_values }) => {
  const frames = Math.floor(input_values.data.length / 320);
  const data = new Float32Array(frames * 3);
  for (let i = 0; i < frames; i++) data[i * 3 + (i < frames / 2 ? 0 : 2)] = 20;
  return { logits: new Tensor("float32", data, [1, frames, 3]) };
}, { vocab_size: 3, pad_token_id: 0 });
export const AutoModelForAudioFrameClassification = model(async () => {
  const data = new Float32Array(589 * 7);
  for (let i = 0; i < 589; i++) data[i * 7 + 2] = 1;
  return { logits: new Tensor("float32", data, [1, 589, 7]) };
});
export const AutoModel = model(async () => ({ last_hidden_state: { data: new Float32Array(256).fill(1) } }));
export const AutoProcessor = model(async (samples) => ({ samples }));
`
const alignmentVocabulary = { '<pad>': 0, '|': 1, e: 2 }

const vendorStubs = {
  'audio-analysis-transcription.js': whisperStub,
  'browser-translation.js': helsinkiStub,
  'pyannote-resources.js': pyannoteResourcesStub,
  'pyannote-community.js': pyannoteCommunityStub,
}

const translatorStub = () => {
  Object.assign(globalThis, {
    Translator: {
      create: async ({ targetLanguage }: { targetLanguage: string }) => {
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
  for (const [name, body] of Object.entries(vendorStubs)) {
    await page.route(`**/vendor/${name}`, (route) =>
      route.fulfill({ contentType: 'text/javascript', body }),
    )
  }
  await page.route('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: transformersStub }),
  )
  await page.route('https://huggingface.co/**/vocab.json', (route) =>
    route.fulfill({ json: alignmentVocabulary }),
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
  for (const language of ['de', 'fr', 'it']) {
    await page.getByRole('combobox', { name: 'Translate to' }).selectOption(language)
  }
  await page.getByRole('button', { name: 'Generate subtitles', exact: true }).click()

  await expect(clip(page, 'Subtitles — EN')).toBeVisible()
  await expect(clip(page, 'Translation — DE')).toBeVisible()
  await expect(clip(page, 'Translation — IT')).toBeVisible()
  await expect(clip(page, 'Translation — FR')).toHaveCount(0)
  await expect(page.getByText(/FR translation failed\. French is not reachable/)).toBeVisible()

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
  const download = await downloading
  expect(download.suggestedFilename()).toBe('acceptance-video.en.srt')
  expect(await readFile((await download.path())!, 'utf8')).toContain('Edited online')
  expect(backendCalls).toEqual([])
})

test('unlocks pyannote with a token once, labels speakers and translates through English', async ({
  page,
}) => {
  await openEditor(page)
  await chooseMedia(page, video)
  await page.getByRole('combobox', { name: 'Spoken language' }).selectOption('de')
  await page.getByRole('combobox', { name: 'Translate to' }).selectOption('es')
  await page.getByRole('checkbox', { name: 'Identify speakers' }).check()
  const generate = page.getByRole('button', { name: 'Generate subtitles', exact: true })
  await page.getByRole('combobox', { name: 'Speaker model' }).selectOption('community-1')
  await expect(generate).toBeDisabled()

  const token = page.getByLabel('Hugging Face token')
  await token.fill('hf_wrong')
  await page.getByRole('button', { name: 'Unlock pyannote' }).click()
  await expect(page.getByRole('alert')).toContainText('Check your HF_TOKEN.')
  await token.fill('hf_valid')
  await page.getByRole('button', { name: 'Unlock pyannote' }).click()
  await expect(page.getByText('pyannote is ready in this browser.')).toBeVisible()

  await generate.click()
  await expect(clip(page, 'Translation — ES · SPEAKER_00')).toBeVisible()
  await expect(page.getByText(/No voice was found behind 1 of 2 lines/)).toBeVisible()
  await expect(page.getByRole('textbox', { name: /Subtitle text/ }).first()).toHaveValue(
    'base heard de',
  )
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const track = dialog.getByRole('combobox', { name: 'Track' })
  const spanish = track.locator('option', { hasText: 'Translation — ES' })
  await track.selectOption((await spanish.getAttribute('value'))!)
  await expect(dialog.getByLabel('File name')).toHaveValue('acceptance-video.es')
  await dialog.getByLabel('File name').fill('renamed.es')
  const speakerNames = dialog.getByRole('checkbox', { name: /speaker names/ })
  await expect(speakerNames).not.toBeChecked()
  await speakerNames.check()
  const downloading = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('renamed.es.srt')
  const exported = await readFile((await download.path())!, 'utf8')
  expect(exported).toContain('SPEAKER_00')
  expect(exported).toContain('en>es de>en base heard de')

  await page.reload()
  await chooseMedia(page, video)
  await page.getByRole('checkbox', { name: 'Identify speakers' }).check()
  await page.getByRole('combobox', { name: 'Speaker model' }).selectOption('community-1')
  await expect(page.getByText('pyannote is ready in this browser.')).toBeVisible()
  await page.getByRole('button', { name: 'Remove model' }).click()
  await expect(page.getByLabel('Hugging Face token')).toHaveValue('')
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))
  expect(stored).not.toContain('hf_valid')
})

test('hides tracks and protects the ones that are not being edited', async ({ page }) => {
  await openEditor(page)
  await chooseMedia(page, video)
  await page.getByRole('combobox', { name: 'Spoken language' }).selectOption('en')
  await page.getByRole('combobox', { name: 'Translate to' }).selectOption('de')
  await page.getByRole('button', { name: 'Generate subtitles', exact: true }).click()
  const bar = page.getByRole('group', { name: 'Subtitle tracks' })
  const edit = (name: string) => bar.getByRole('button', { name: `Edit: ${name}` })
  const english = clip(page, 'Subtitles — EN')
  const german = clip(page, 'Translation — DE')
  await expect(edit('Subtitles — EN')).toHaveAttribute('aria-pressed', 'true')
  await expect(german).toHaveAttribute('data-locked', 'true')
  await expect(english).not.toHaveAttribute('data-locked')

  await page.getByRole('button', { name: 'Jump to cue' }).first().click()
  const shown = page.getByTestId('subtitle-preview-cue')
  await expect(shown).toHaveCount(2)
  await bar.getByRole('button', { name: 'Hide: Subtitles — EN' }).click()
  await expect(shown).toHaveCount(1)
  await expect(shown).toContainText('en>de')
  await bar.getByRole('button', { name: 'Show: Subtitles — EN' }).click()
  await expect(shown).toHaveCount(2)

  // The first press on a protected clip only chooses its track.
  const before = await german.boundingBox()
  await german.click()
  await expect(edit('Translation — DE')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('textbox', { name: /Subtitle text/ }).first()).toHaveValue(/en>de/)
  await expect(english).toHaveAttribute('data-locked', 'true')
  expect((await german.boundingBox())!.x).toBe(before!.x)

  // Deleting everything selected leaves the other track alone, and undo leaves no lock behind.
  await page.locator('[data-slot="timeline-editor"]').focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await expect(german).toHaveCount(0)
  await expect(english).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(german).toBeVisible()
  await bar.getByRole('button', { name: 'Edit one track at a time' }).click()
  await expect(english).not.toHaveAttribute('data-locked')
  await expect(german).not.toHaveAttribute('data-locked')
})

test('shows which step is running and how far it is', async ({ page }) => {
  await openEditor(page)
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('https://huggingface.co/**/vocab.json', async (route) => {
    await held
    await route.fulfill({ json: alignmentVocabulary })
  })
  await chooseMedia(page, video)
  await page.getByRole('combobox', { name: 'Spoken language' }).selectOption('en')
  await page.getByRole('checkbox', { name: 'Word alignment' }).check()
  await page.getByRole('checkbox', { name: 'Identify speakers' }).check()
  await page.getByRole('button', { name: 'Generate subtitles', exact: true }).click()
  const steps = page.locator('.generation-progress li')
  await expect(steps).toHaveText([/Transcribing/, /Aligning/, /Identifying speakers/])
  await expect(steps.nth(0)).toHaveAttribute('data-state', 'done')
  await expect(steps.nth(1)).toHaveAttribute('data-state', 'active')
  await expect(steps.nth(2)).toHaveAttribute('data-state', 'waiting')
  await expect(page.getByRole('progressbar', { name: 'Aligning' })).toBeVisible()
  release()
  await expect(clip(page, 'Subtitles — EN · SPEAKER_00')).toBeVisible()
})

test('aligns lines to their words and finds speakers without a token', async ({ page }) => {
  await openEditor(page)
  await chooseMedia(page, video)
  await page.getByRole('combobox', { name: 'Spoken language' }).selectOption('en')
  await page.getByRole('checkbox', { name: 'Word alignment' }).check()
  await page.getByRole('checkbox', { name: 'Identify speakers' }).check()
  await expect(page.getByLabel('Hugging Face token')).toHaveCount(0)
  await page.getByRole('button', { name: 'Generate subtitles', exact: true }).click()
  await expect(clip(page, 'Subtitles — EN · SPEAKER_00')).toBeVisible()
  // Whisper said 0.1 s. Both lines' 26 characters fill the last audible frames of the 6-second clip.
  const start = page.getByRole('textbox', { name: 'Start time' }).first()
  await expect(start).toHaveValue('00:05.515')
  await expect(page.getByText(/could not be/)).toHaveCount(0)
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

test('offers to clean up repeated lines and can undo it', async ({ page }) => {
  await openEditor(page)
  await chooseMedia(page, video)
  await expect(clip(page, 'acceptance-video.mp4')).toBeVisible()
  const looping = ['Hello.', 'I am stuck.', 'I am stuck.', 'i am stuck', 'I am stuck!', 'Bye.']
    .map((text, i) => `${i + 1}\n00:00:00,${i + 1}00 --> 00:00:00,${i + 1}90\n${text}\n`)
    .join('\n')
  await page.locator('input[type="file"][aria-label="Import subtitles"]').setInputFiles({
    name: 'loop.srt',
    mimeType: 'application/x-subrip',
    buffer: Buffer.from(looping),
  })
  const texts = page.getByRole('textbox', { name: /Subtitle text/ })
  const notice = page.getByRole('region', { name: 'Repeated lines' })
  await expect(notice).toContainText('Repeated lines 2–5 “I am stuck.”')
  await expect(page.locator('.cue[data-repeated]')).toHaveCount(3)
  await notice.getByRole('button', { name: 'Show' }).click()
  await expect(page.locator('.cue[aria-current="true"]')).toHaveAttribute('data-number', '2')

  await notice.getByRole('button', { name: 'Keep first' }).click()
  await expect(texts).toHaveCount(3)
  await expect(texts.nth(1)).toHaveValue('I am stuck.')
  await expect(texts.nth(2)).toHaveValue('Bye.')
  await expect(notice).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(texts).toHaveCount(6)

  await notice.getByRole('button', { name: 'Keep all' }).click()
  await expect(notice).toHaveCount(0)
  await expect(page.locator('.cue[data-repeated]')).toHaveCount(0)
  await expect(texts).toHaveCount(6)
})

test('keeps the merge tool available beside the editor', async ({ page }) => {
  await openEditor(page)
  // On a slow connection the prerendered page is visible before its scripts can handle a click.
  await page.route('**/merge/_next/static/chunks/*.js', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_000))
    await route.continue()
  })
  await page.getByRole('link', { name: /Merge them into one/ }).click()
  await expect(page.getByRole('heading', { name: 'Merge two subtitle files into one' })).toBeVisible()
  await page.getByRole('button', { name: 'Try two example files' }).click()
  await expect(page.getByText(/^Top to bottom:/)).toBeVisible()
  await page.getByRole('link', { name: 'Open the subtitle editor' }).click()
  await expect(page.getByRole('heading', { name: 'Subtitle Editor' })).toBeVisible()
})
