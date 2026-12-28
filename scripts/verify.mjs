import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'

const isWindows = process.platform === 'win32'
const npm = isWindows ? 'npm.cmd' : 'npm'

// `openspec/` 不在版本控制内（见仓库根 `.gitignore`）。
// 没有该目录时跳过校验，而不是让没有 OpenSpec 产物的克隆直接失败。
const hasOpenspec = existsSync(resolve('openspec'))

const steps = [
  ['TypeScript 类型检查', ['run', 'typecheck']],
  ['ESLint', ['run', 'lint']],
  ['Prettier 格式检查', ['run', 'format:check']],
  ['单元测试', ['run', 'test']]
]

if (hasOpenspec) {
  steps.push(['OpenSpec 校验', ['run', 'openspec:validate']])
} else {
  console.log('[verify] 跳过 OpenSpec 校验（仓库中没有 openspec/ 目录）。')
}

for (const [name, args] of steps) {
  console.log(`\n[verify] ${name} ...`)
  const startedAt = Date.now()
  const result = spawnSync(npm, args, { stdio: 'inherit', shell: isWindows })
  if (result.status !== 0) {
    console.error(`\n[verify] ${name} 失败（退出码 ${result.status ?? 'null'}）。`)
    process.exit(result.status ?? 1)
  }
  console.log(`[verify] ${name} 通过（${Date.now() - startedAt}ms）`)
}

console.log('\n[verify] 全部通过。')
