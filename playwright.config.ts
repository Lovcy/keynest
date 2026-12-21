import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './src/test/e2e',
  testIgnore: /performance\.spec\.ts/,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']]
})
