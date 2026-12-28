// The browser's built-in, on-device Translator API. Chrome ships it; other browsers do not yet.
export type Translator = {
  translate: (text: string, options?: { signal?: AbortSignal }) => Promise<string>
  destroy: () => void
}

type TranslatorFactory = {
  create: (options: {
    sourceLanguage: string
    targetLanguage: string
    signal?: AbortSignal
  }) => Promise<Translator>
}

function factory(): TranslatorFactory | undefined {
  return (globalThis as { Translator?: TranslatorFactory }).Translator
}

export const canTranslate = () => factory() !== undefined

/** Call directly from a click: the first use of a language pair may need that to download. */
export async function createTranslator(
  sourceLanguage: string,
  targetLanguage: string,
  signal: AbortSignal,
): Promise<Translator> {
  const translators = factory()
  if (!translators) {
    throw new Error('This browser has no built-in translator.')
  }
  return translators.create({ sourceLanguage, targetLanguage, signal })
}
