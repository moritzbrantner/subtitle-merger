import {
  runBrowserWorker,
  type BrowserTranscriptionProgress,
} from '../../../site/lib/browser-transcription'

type Leg = readonly [source: string, target: string]

export type Translation = {
  pivoted: boolean
  translate: (
    texts: string[],
    onProgress: (progress: BrowserTranscriptionProgress) => void,
    signal: AbortSignal,
  ) => Promise<string[]>
}

// Languages the pinned Helsinki-NLP OPUS-MT adapter translates to and from English.
const helsinkiLanguages = ['de', 'es', 'fr', 'nl']

/** The Helsinki models to run in order. Pairs without English pass through it. */
export function helsinkiLegs(source: string, target: string): Leg[] | undefined {
  const known = (language: string) => language === 'en' || helsinkiLanguages.includes(language)
  if (source === target || !known(source) || !known(target)) return undefined
  return source === 'en' || target === 'en'
    ? [[source, target]]
    : [
        [source, 'en'],
        ['en', target],
      ]
}

// Chrome's built-in, on-device translator covers languages without a pinned Helsinki model.
type BuiltInTranslator = {
  create: (options: {
    sourceLanguage: string
    targetLanguage: string
    signal: AbortSignal
    monitor: (monitor: EventTarget) => void
  }) => Promise<{
    translate: (text: string, options: { signal: AbortSignal }) => Promise<string>
    destroy: () => void
  }>
}

const builtInTranslator = () => (globalThis as { Translator?: BuiltInTranslator }).Translator

const stallLimitMs = 45_000

/** Chrome can leave a language download pending forever, so give up once it stops moving. */
function untilStalled<Result>(pending: Promise<Result>, lastActivity: () => number) {
  const since = Date.now()
  let timer: ReturnType<typeof setInterval>
  const stalled = new Promise<never>((_, reject) => {
    timer = setInterval(() => {
      if (Date.now() - Math.max(since, lastActivity()) > stallLimitMs) {
        reject(
          new Error(
            "Chrome did not provide this language. Try again, or check that Chrome's translation is turned on.",
          ),
        )
      }
    }, 1_000)
  })
  return Promise.race([pending, stalled]).finally(() => clearInterval(timer))
}

export function canTranslate(source: string, target: string): boolean {
  return helsinkiLegs(source, target) !== undefined || builtInTranslator() !== undefined
}

/** Call directly from a click: the built-in translator may need that to download a language. */
export function prepareTranslation(
  source: string,
  target: string,
  signal: AbortSignal,
): Translation {
  const legs = helsinkiLegs(source, target)
  if (legs) {
    return {
      pivoted: legs.length > 1,
      translate: (texts, onProgress, jobSignal) =>
        runBrowserWorker<string[]>(
          'translation-worker.js',
          { texts, legs },
          { onProgress, signal: jobSignal },
        ),
    }
  }
  let downloaded = 0
  const creating = builtInTranslator()?.create({
    sourceLanguage: source,
    targetLanguage: target,
    signal,
    monitor: (monitor) => {
      monitor.addEventListener('downloadprogress', () => {
        downloaded = Date.now()
      })
    },
  })
  // The failure is reported when the translation is used, which may be much later.
  creating?.catch(() => undefined)
  return {
    pivoted: false,
    translate: async (texts, onProgress, jobSignal) => {
      if (!creating) {
        throw new Error('This language needs the translator built into desktop Chrome.')
      }
      const translator = await untilStalled(creating, () => downloaded)
      try {
        const translated: string[] = []
        for (const text of texts) {
          translated.push(await translator.translate(text, { signal: jobSignal }))
          const percent = (translated.length / texts.length) * 100
          onProgress({ stage: 'translate', detail: { percent } })
        }
        return translated
      } finally {
        translator.destroy()
      }
    },
  }
}
