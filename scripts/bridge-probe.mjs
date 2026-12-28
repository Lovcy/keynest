#!/usr/bin/env node
/**
 * 浏览器桥接联调脚本：启动 Native Messaging host，发送 PING 与 GET_VAULT_STATUS。
 *
 * 用法：
 *   node scripts/bridge-probe.mjs
 *   node scripts/bridge-probe.mjs "C:\Program Files\KeyNest\keynest.exe"
 *
 * 运行前主程序需要已经启动；未解锁时 GET_MATCHES 会返回 E_LOCKED。
 */
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { clearTimeout, setTimeout } from 'node:timers'

const require = createRequire(import.meta.url)
const electronBinary = require('electron')

const target = process.argv[2] ?? join(process.cwd(), 'out', 'main', 'index.js')
const isScript = target.endsWith('.js')
const command = isScript ? electronBinary : target
const args = isScript ? [target] : []

const HEADER_BYTES = 4
const REQUEST_TIMEOUT_MS = 10_000

function encodeFrame(message) {
  const payload = Buffer.from(JSON.stringify(message), 'utf8')
  const frame = Buffer.alloc(HEADER_BYTES + payload.length)
  // Chrome 按主机本地字节序解析长度字段，Windows 为小端。
  frame.writeUInt32LE(payload.length, 0)
  payload.copy(frame, HEADER_BYTES)
  return frame
}

function createDecoder(onMessage) {
  let buffer = Buffer.alloc(0)
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk])
    for (;;) {
      if (buffer.length < HEADER_BYTES) return
      const length = buffer.readUInt32LE(0)
      if (buffer.length < HEADER_BYTES + length) return
      const payload = buffer.subarray(HEADER_BYTES, HEADER_BYTES + length)
      buffer = buffer.subarray(HEADER_BYTES + length)
      const message = JSON.parse(payload.toString('utf8'))
      // host 启动时会补发一条 requestId 为空的 stdout 对齐帧，这里跳过。
      if (message.requestId === '') continue
      onMessage(message)
    }
  }
}

const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] })

const timer = setTimeout(() => {
  console.error('等待 host 响应超时')
  child.kill()
  process.exitCode = 1
}, REQUEST_TIMEOUT_MS)

let step = 0
const requests = [
  { protocolVersion: 1, requestId: 'probe-1', type: 'PING' },
  { protocolVersion: 1, requestId: 'probe-2', type: 'GET_VAULT_STATUS' }
]

child.stdout.on(
  'data',
  createDecoder((message) => {
    console.log(JSON.stringify(message, null, 2))
    step += 1
    if (step < requests.length) {
      child.stdin.write(encodeFrame(requests[step]))
    } else {
      clearTimeout(timer)
      child.stdin.end()
      child.kill()
      process.exit(0)
    }
  })
)

child.on('exit', (code) => {
  if (step < requests.length) {
    clearTimeout(timer)
    console.error(`host 提前退出（code=${code}），只收到 ${step} 条响应`)
    process.exitCode = 1
  }
})

child.stdin.write(encodeFrame(requests[0]))
