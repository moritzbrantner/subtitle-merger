import baseConfig from './playwright.config'

// Tests the site as published. Set PAGES_URL to check the deployment instead of the local build.
const deployed = process.env['PAGES_URL']
const root = '.tmp-playwright/pages'

export default {
  ...baseConfig,
  use: {
    ...baseConfig.use,
    baseURL: deployed ?? 'http://127.0.0.1:5176/subtitle-merger/',
  },
  webServer: deployed
    ? undefined
    : {
        command: `mkdir -p ${root} && ln -sfn ../../pages-dist ${root}/subtitle-merger && python3 -m http.server 5176 --bind 127.0.0.1 --directory ${root}`,
        reuseExistingServer: false,
        timeout: 30_000,
        url: 'http://127.0.0.1:5176/subtitle-merger/',
      },
}
