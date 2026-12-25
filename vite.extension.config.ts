import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

const root = resolve('extension')
const manifestPath = resolve('dist-extension/manifest.json')
const packageJsonPath = resolve('package.json')

/**
 * 扩展版本始终取自 package.json。
 *
 * manifest 模板里不写 `version`，由构建时注入，避免应用版本与扩展版本各自维护、
 * 升级后不一致。Chrome 要求已解压扩展的 manifest 必须有 `version`，因此这一步
 * 是构建的必需环节。
 */
export function applyManifestVersion(manifest: string, version: string): string {
  const parsed = JSON.parse(manifest) as Record<string, unknown>
  parsed.version = version
  return `${JSON.stringify(parsed, null, 2)}\n`
}

function manifestVersionPlugin(): Plugin {
  return {
    name: 'keynest-manifest-version',
    apply: 'build',
    closeBundle() {
      const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { version: string }
      const manifest = readFileSync(manifestPath, 'utf8')
      writeFileSync(manifestPath, applyManifestVersion(manifest, pkg.version))
    }
  }
}

export default defineConfig({
  root,
  publicDir: resolve(root, 'public'),
  resolve: {
    alias: {
      '@shared': resolve('src/shared')
    }
  },
  plugins: [manifestVersionPlugin()],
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
