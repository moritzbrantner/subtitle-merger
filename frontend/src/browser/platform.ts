import type { EditorPlatform } from '../platform'
import * as generation from './generation'
import * as media from './media'

/** Runs the editor without a server, as published on GitHub Pages. */
export const browserPlatform: EditorPlatform = {
  opensPaths: false,
  mergeToolUrl: `${import.meta.env.BASE_URL}merge/`,
  media,
  generation: {
    models: ['tiny', 'base', 'small'],
    defaultModel: 'base',
    alignment: false,
    requiresLanguage: true,
    ...generation,
  },
}
