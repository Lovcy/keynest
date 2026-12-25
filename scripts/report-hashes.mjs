import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const distDir = resolve('dist')
const docsDir = resolve('docs')

/** 从 electron-builder.yml 读取 productName，只收录本次构建的产物，
 * 避免 dist/ 里残留的旧产品名安装包被算进校验和清单与 Release 资产。 */
async function readProductName() {
  const yml = await readFile(resolve('electron-builder.yml'), 'utf8')
  const match = /^productName:\s*(.+)$/m.exec(yml)
  if (!match) throw new Error('electron-builder.yml 缺少 productName')
  return match[1].trim().replace(/^["']|["']$/g, '')
}

async function main() {
  let entries
  try {
    entries = await readdir(distDir)
  } catch {
    console.error('未找到 dist 目录，请先运行 npm run dist')
    process.exitCode = 1
    return
  }

  const prefix = `${await readProductName()}-`
  const artifacts = []
  for (const name of entries
    .filter((entry) => entry.toLowerCase().endsWith('.exe') && entry.startsWith(prefix))
    .sort()) {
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
    console.error(`dist 目录中没有 ${prefix}*.exe 产物`)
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

  // 纯文本清单放在 dist/ 下，与产物同级，方便用户直接 `certutil -hashfile` 或
  // `Get-FileHash` 逐条核对；JSON 继续供 CI 与脚本消费。
  const checksumLines = artifacts
    .map((artifact) => `${artifact.sha256}  ${artifact.file.slice('dist/'.length)}`)
    .join('\n')
  await writeFile(join(distDir, 'SHA256SUMS.txt'), `${checksumLines}\n`, 'utf8')

  for (const artifact of artifacts) {
    console.log(`${artifact.file}\t${artifact.sizeMb} MB\t${artifact.sha256}`)
  }
  console.log('产物哈希已写入 docs/artifact-hashes.json')
  console.log(`校验和清单已写入 dist/SHA256SUMS.txt（${artifacts.length} 条）`)
}

await main()
