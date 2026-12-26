import { spawnSync } from 'node:child_process'
import process from 'node:process'

const isWindows = process.platform === 'win32'
const npm = isWindows ? 'npm.cmd' : 'npm'

const steps = [
  ['TypeScript 类型检查', ['run', 'typecheck']],
  ['ESLint', ['run', 'lint']],
  ['Prettier 格式检查', ['run', 'format:check']],
  ['单元测试', ['run', 'test']],
  ['OpenSpec 校验', ['run', 'openspec:validate']]
]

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
