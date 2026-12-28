import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const root = resolve('extension')

// content script 由 chrome.scripting.executeScript({ files }) 以 classic script 注入，
// 必须打成单个 IIFE，不能带 import/export，因此与 popup 分开构建。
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
      input: resolve(root, 'content.ts'),
      output: {
        format: 'iife',
        entryFileNames: 'content.js'
      }
    }
  }
})
