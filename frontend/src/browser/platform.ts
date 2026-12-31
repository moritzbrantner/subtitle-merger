import type { EditorPlatform } from '../platform'
import * as generation from './generation'
import * as media from './media'
import * as speakerAccess from './speakers'
import { canTranslate } from './translation'

/** Runs the editor without a server, as published on GitHub Pages. */
export const browserPlatform: EditorPlatform = {
  opensPaths: false,
  mergeToolUrl: `${import.meta.env.BASE_URL}merge/`,
  media,
  generation: {
    models: ['tiny', 'base', 'small'],
    defaultModel: 'base',
    alignsByDefault: false,
    alignmentDownload: (language) => (language === 'en' ? '0.4 GB' : '1.3 GB'),
    requiresLanguage: true,
    canTranslate,
    speakerModels: speakerAccess.speakerModels,
    speakerAccess,
    ...generation,
  },
}
