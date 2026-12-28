import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const root = resolve('extension')

// MV3 service worker 以 ES module 加载，与 content script 的 IIFE 产物分开构建。
export default defineConfig({
  root,
  publicDir: false,
  resolve: {
    alias: {
      '@shared': resolve('src/shared')
    }
  },
  build: {
    outDir: resolve('dist-extension'),
    emptyOutDir: false,
    target: 'chrome114',
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: resolve(root, 'background.ts'),
      output: {
        format: 'es',
        entryFileNames: 'background.js'
      }
    }
  }
})
