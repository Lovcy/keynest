import { spawnSync } from 'node:child_process'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve('.')
const docsDir = resolve('docs')
const nodeModulesDir = join(root, 'node_modules')

function normalizeLicense(pkg) {
  const raw = pkg.license ?? pkg.licenses
  if (!raw) return 'UNKNOWN'
  if (typeof raw === 'string') return raw
  if (Array.isArray(raw)) {
    return raw
      .map((entry) => (typeof entry === 'string' ? entry : entry?.type))
      .filter(Boolean)
      .join(' OR ')
  }
  if (typeof raw === 'object' && raw.type) return raw.type
  return 'UNKNOWN'
}

/** 递归收集 node_modules 下所有 name@version → 许可证，兼容嵌套安装。 */
async function collectInstalledLicenses(dir, map, depth = 0) {
  if (depth > 8) return
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (entry.name === '.bin' || entry.name === '.cache') continue

    const packageDir = join(dir, entry.name)
    if (entry.name.startsWith('@')) {
      await collectInstalledLicenses(packageDir, map, depth + 1)
      continue
    }

    try {
      const pkg = JSON.parse(await readFile(join(packageDir, 'package.json'), 'utf8'))
      if (pkg.name && pkg.version) {
        const key = `${pkg.name}@${pkg.version}`
        if (!map.has(key)) map.set(key, normalizeLicense(pkg))
      }
    } catch {
      // 没有 package.json 的目录（如链接、临时目录）直接跳过。
    }

    await collectInstalledLicenses(join(packageDir, 'node_modules'), map, depth + 1)
  }
}

function collectTreeDependencies(dependencies, set) {
  for (const [name, info] of Object.entries(dependencies ?? {})) {
    if (info?.version) set.add(`${name}@${info.version}`)
    collectTreeDependencies(info?.dependencies, set)
  }
}

async function main() {
  // --omit=dev 等价于旧版 --production：只列运行时依赖，即 electron-builder 实际打包进 asar 的部分。
  const npmLs = spawnSync('npm', ['ls', '--all', '--json', '--omit=dev'], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32'
  })

  let tree
  try {
    tree = JSON.parse(npmLs.stdout)
  } catch {
    console.error('无法解析 `npm ls --all --json --omit=dev` 的输出')
    console.error(npmLs.stderr || '')
    process.exitCode = 1
    return
  }

  const runtimeKeys = new Set()
  collectTreeDependencies(tree.dependencies, runtimeKeys)

  const installedLicenses = new Map()
  await collectInstalledLicenses(nodeModulesDir, installedLicenses)

  const rows = [...runtimeKeys]
    .map((key) => {
      // 作用域包形如 `@scope/name@1.2.3`，用最后一个 @ 切分。
      const at = key.lastIndexOf('@')
      return {
        name: key.slice(0, at),
        version: key.slice(at + 1),
        license: installedLicenses.get(key) ?? 'UNKNOWN'
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))

  const unknown = rows.filter((row) => row.license === 'UNKNOWN')
  const licenseSummary = [...new Set(rows.map((row) => row.license))].sort()

  const lines = [
    '# 第三方依赖许可证',
    '',
    '> 本文件由 `npm run report:licenses` 生成，请勿手工编辑。',
    '> 只列出运行时依赖（`npm ls --omit=dev`），即实际打包进安装包的部分。',
    '',
    `- 生成时间：${new Date().toISOString()}`,
    `- 依赖数量：${rows.length}`,
    `- 许可证类型：${licenseSummary.join('、')}`,
    '',
    '| 包名 | 版本 | 许可证 |',
    '| --- | --- | --- |',
    ...rows.map((row) => `| \`${row.name}\` | ${row.version} | ${row.license} |`),
    ''
  ]

  await mkdir(docsDir, { recursive: true })
  const outputPath = join(docsDir, 'THIRD_PARTY_LICENSES.md')
  await writeFile(outputPath, lines.join('\n'), 'utf8')

  console.log(`第三方依赖许可证已写入 ${outputPath}（${rows.length} 个包）`)
  if (unknown.length > 0) {
    console.warn(`警告：${unknown.length} 个包未能解析许可证：`)
    for (const row of unknown) console.warn(`  - ${row.name}@${row.version}`)
  }
}

await main()
