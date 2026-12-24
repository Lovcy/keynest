import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const root = resolve('extension')

export default defineConfig({
  root,
  publicDir: resolve(root, 'public'),
  resolve: {
    alias: {
      '@shared': resolve('src/shared')
    }
  },
  build: {
    outDir: resolve('dist-extension'),
    emptyOutDir: true,
    target: 'chrome114',
    // chrome114 原生支持 modulepreload，关掉 polyfill 以免产物里出现 fetch。
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        popup: resolve(root, 'popup.html')
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  }
})
