import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  workers: 2,
  timeout: 30000,
  expect: { timeout: 4000 },
  use: {
    baseURL: 'http://127.0.0.1:4173/',
    locale: 'zh-TW',
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  webServer: {
    command: 'node e2e/serve.ts',
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: false,
  },
})
