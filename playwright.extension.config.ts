import { defineConfig } from '@playwright/test'

// 扩展 E2E 需要打包产物与真实浏览器，单独配置以免拖慢常规 E2E。
export default defineConfig({
  testDir: './src/test/e2e-extension',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']]
})
