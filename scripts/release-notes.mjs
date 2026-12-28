import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const refName = process.env.GITHUB_REF_NAME

let version
if (refName) {
  version = refName.replace(/^v/, '')
} else {
  const pkg = JSON.parse(await readFile(resolve('package.json'), 'utf8'))
  version = pkg.version
}

const changelog = await readFile(resolve('CHANGELOG.md'), 'utf8')
const lines = changelog.split(/\r?\n/)
const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const headingPattern = new RegExp(`^## \\[${escaped}\\]`)

const start = lines.findIndex((line) => headingPattern.test(line))
if (start === -1) {
  console.error(`CHANGELOG.md 中未找到版本 ${version}`)
  process.exitCode = 1
} else {
  let end = lines.length
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^## \[/.test(lines[index])) {
      end = index
      break
    }
  }
  const section = lines.slice(start, end).join('\n').trimEnd()
  await writeFile(resolve('dist/RELEASE-NOTES.md'), `${section}\n`, 'utf8')
  console.log(`版本说明已写入 dist/RELEASE-NOTES.md（${version}）`)
}
