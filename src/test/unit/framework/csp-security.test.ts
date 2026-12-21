import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  configureApplicationMenu,
  validateCspHtml,
  validateRendererCspFile,
  type ApplicationMenuAdapter
} from '../../../main/security'

const VALID_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; " +
  "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

function html(csp = VALID_CSP): string {
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${csp}" /></head><body></body></html>`
}

let directory: string

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'password-workbench-csp-'))
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

describe('CSP 校验', () => {
  it('接受约定的 CSP', () => {
    expect(validateCspHtml(html())).toEqual({ ok: true })
  })

  it('缺失 CSP meta 时拒绝', () => {
    expect(validateCspHtml('<!doctype html><html><head></head></html>')).toEqual({
      ok: false,
      reason: 'missing'
    })
  })

  it('脚本来源包含远程地址时拒绝', () => {
    expect(
      validateCspHtml(
        html(VALID_CSP.replace("script-src 'self'", "script-src 'self' https://cdn.example.test"))
      )
    ).toEqual({ ok: false, reason: 'script' })
  })

  it('脚本来源包含内联或 eval 时拒绝', () => {
    expect(
      validateCspHtml(
        html(VALID_CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"))
      )
    ).toEqual({ ok: false, reason: 'script' })
    expect(
      validateCspHtml(
        html(VALID_CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'"))
      )
    ).toEqual({ ok: false, reason: 'script' })
  })

  it('缺少 default-src 或 default-src 非 self 时拒绝', () => {
    expect(validateCspHtml(html(VALID_CSP.replace("default-src 'self'; ", '')))).toEqual({
      ok: false,
      reason: 'default-src'
    })
    expect(validateCspHtml(html(VALID_CSP.replace("default-src 'self'", 'default-src *')))).toEqual(
      { ok: false, reason: 'default-src' }
    )
  })

  it('connect-src 与 object-src 必须为 none', () => {
    expect(
      validateCspHtml(html(VALID_CSP.replace("connect-src 'none'", "connect-src 'self'")))
    ).toEqual({ ok: false, reason: 'connect' })
    expect(
      validateCspHtml(html(VALID_CSP.replace("object-src 'none'", "object-src 'self'")))
    ).toEqual({ ok: false, reason: 'object' })
  })

  it('base-uri、form-action 与 frame-ancestors 缺失时拒绝', () => {
    expect(validateCspHtml(html(VALID_CSP.replace("base-uri 'none'; ", '')))).toEqual({
      ok: false,
      reason: 'base-uri'
    })
    expect(validateCspHtml(html(VALID_CSP.replace("form-action 'none'; ", '')))).toEqual({
      ok: false,
      reason: 'form-action'
    })
    expect(validateCspHtml(html(VALID_CSP.replace("; frame-ancestors 'none'", '')))).toEqual({
      ok: false,
      reason: 'frame-ancestors'
    })
  })

  it('支持内容属性在前或使用单引号', () => {
    const contentFirst = `<meta content="${VALID_CSP}" http-equiv='Content-Security-Policy'>`
    expect(validateCspHtml(contentFirst)).toEqual({ ok: true })
  })
})

describe('渲染页面 CSP 文件校验', () => {
  it('读取合法页面并通过校验', async () => {
    const filePath = join(directory, 'index.html')
    await fs.writeFile(filePath, html())
    await expect(validateRendererCspFile(filePath)).resolves.toEqual({ ok: true })
  })

  it('读取含非法脚本来源的页面并拒绝', async () => {
    const filePath = join(directory, 'index.html')
    await fs.writeFile(
      filePath,
      html(VALID_CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'"))
    )
    await expect(validateRendererCspFile(filePath)).resolves.toEqual({
      ok: false,
      reason: 'script'
    })
  })

  it('文件不存在或无法读取时按缺失处理', async () => {
    await expect(validateRendererCspFile(join(directory, 'missing.html'))).resolves.toEqual({
      ok: false,
      reason: 'missing'
    })
  })
})

describe('应用菜单', () => {
  it('打包环境清空应用菜单', () => {
    const menu: ApplicationMenuAdapter = { setApplicationMenu: vi.fn() }
    configureApplicationMenu(true, menu)
    expect(menu.setApplicationMenu).toHaveBeenCalledWith(null)
  })

  it('开发环境保留默认菜单', () => {
    const menu: ApplicationMenuAdapter = { setApplicationMenu: vi.fn() }
    configureApplicationMenu(false, menu)
    expect(menu.setApplicationMenu).not.toHaveBeenCalled()
  })
})
