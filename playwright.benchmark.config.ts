import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './src/test/e2e',
  testMatch: /performance\.spec\.ts/,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']]
})
