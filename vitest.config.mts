import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve('src/shared')
    }
  },
  test: {
    environment: 'node',
    setupFiles: ['src/test/setup.ts'],
    include: ['src/test/**/*.test.ts', 'src/test/**/*.test.tsx'],
    // CI 上并行跑测试文件会有 CPU 竞争：PasswordGeneratorPanel 这类用例的等待上限是 5s，
    // 默认 5s 的测试超时会被等待本身吃掉，这里留出余量。
    testTimeout: 20_000
  }
})
