import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const distDir = resolve('dist')
const docsDir = resolve('docs')

async function main() {
  let entries
  try {
    entries = await readdir(distDir)
  } catch {
    console.error('未找到 dist 目录，请先运行 npm run dist')
    process.exitCode = 1
    return
  }

  const artifacts = []
  for (const name of entries.filter((entry) => entry.toLowerCase().endsWith('.exe')).sort()) {
    const filePath = join(distDir, name)
    const fileStat = await stat(filePath)
    if (!fileStat.isFile()) continue
    const bytes = await readFile(filePath)
    artifacts.push({
      file: `dist/${name}`,
      sizeBytes: bytes.byteLength,
      sizeMb: Math.round((bytes.byteLength / 1024 ** 2) * 10) / 10,
      sha256: createHash('sha256').update(bytes).digest('hex')
    })
  }

  if (artifacts.length === 0) {
    console.error('dist 目录中没有 .exe 产物')
    process.exitCode = 1
    return
  }

  const report = { generatedAt: new Date().toISOString(), artifacts }
  await mkdir(docsDir, { recursive: true })
  await writeFile(
    join(docsDir, 'artifact-hashes.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8'
  )

  for (const artifact of artifacts) {
    console.log(`${artifact.file}\t${artifact.sizeMb} MB\t${artifact.sha256}`)
  }
  console.log('产物哈希已写入 docs/artifact-hashes.json')
}

await main()
