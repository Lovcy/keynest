// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { message } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { Credential, VaultPayload } from '@shared/types/vault'
import type { ExternalImportResult, WorkbenchApi } from '@shared/types/ipc'
import { ImportPanel } from '../../../renderer/src/components/transfer/ImportPanel'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-19T00:00:00.000Z'

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'cred-current',
    name: '示例站点',
    type: 'website',
    url: 'https://example.test/login',
    typeFields: {},
    imageId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [
      {
        passwordHistory: [],
        id: 'item-current',
        name: '主号',
        username: 'user@example.test',
        password: 'current-secret',
        notes: '',
        isDefault: true,
        createdAt: NOW,
        updatedAt: NOW
      }
    ],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

function payload(overrides: Partial<VaultPayload['vault']> = {}, credentials: Credential[] = []) {
  return {
    schemaVersion: 5 as const,
    vault: {
      id: 'vault-current',
      name: '当前密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 },
      ...overrides
    },
    tags: [],
    images: {},
    credentials,
    trash: []
  } satisfies VaultPayload
}

function statsFor(value: VaultPayload) {
  return {
    credentials: value.credentials.length,
    items: value.credentials.reduce((total, entry) => total + entry.items.length, 0),
    images: Object.keys(value.images).length
  }
}

function installApi(
  decrypted: VaultPayload,
  overrides: Record<string, unknown> = {},
  external?: ExternalImportResult
) {
  const api = {
    dialog: {
      pickImportFile: vi.fn(async () => ({
        ok: true as const,
        data: { path: 'C:/backup/x.vault' }
      })),
      pickExternalImportFile: vi.fn(async () => ({
        ok: true as const,
        data: { path: 'C:/backup/x.csv' }
      }))
    },
    vault: {
      decryptImport: vi.fn(async () => ({
        ok: true as const,
        data: { payload: decrypted, stats: statsFor(decrypted) }
      })),
      parseExternalImport: vi.fn(async () => ({
        ok: true as const,
        data:
          external ??
          ({
            payload: payload({}, []),
            stats: { credentials: 0, items: 0, images: 0 },
            failures: [],
            failedRows: 0,
            imageFailures: [],
            source: 'chrome',
            sourceOverridden: false
          } satisfies ExternalImportResult)
      })),
      createSafetyBackup: vi.fn(async () => ({
        ok: true as const,
        data: { path: 'C:/vault/x.pre-import.vault' }
      })),
      exportImportTemplate: vi.fn(async () => ({
        ok: true as const,
        data: { path: 'C:/backup/钥匣导入模板.csv' }
      })),
      save: vi.fn(async (input: { payload: VaultPayload }) => ({
        ok: true as const,
        data: { savedAt: NOW, revision: input.payload.vault.revision }
      })),
      ...((overrides.vault as object) ?? {})
    },
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== 'vault'))
  }
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: api as unknown as WorkbenchApi
  })
  return api
}

function externalResult(
  credentials: Credential[],
  failures: ExternalImportResult['failures'] = []
): ExternalImportResult {
  const incoming = payload({ id: 'vault-external' }, credentials)
  return {
    payload: incoming,
    stats: statsFor(incoming),
    failures,
    failedRows: failures.length,
    imageFailures: [],
    source: 'chrome',
    sourceOverridden: false
  }
}

async function selectCsvSource(): Promise<void> {
  fireEvent.click(screen.getByRole('radio', { name: /CSV 文件/ }))
}

async function parseCsv(): Promise<void> {
  await selectCsvSource()
  fireEvent.click(screen.getByRole('button', { name: /选择 CSV 文件/ }))
  await screen.findByText('C:/backup/x.csv')
  fireEvent.click(screen.getByRole('button', { name: /解析并预览/ }))
}

async function selectVaultSource(): Promise<void> {
  fireEvent.click(screen.getByRole('radio', { name: /本应用导出的 \.vault/ }))
}

async function decryptFile(): Promise<void> {
  await selectVaultSource()
  fireEvent.click(screen.getByRole('button', { name: /选择导入文件/ }))
  await screen.findByText('C:/backup/x.vault')
  fireEvent.change(screen.getByLabelText('导入文件密码'), {
    target: { value: 'import-password' }
  })
  fireEvent.click(screen.getByRole('button', { name: /解密并预览/ }))
  await screen.findByText('导入文件摘要')
}

beforeEach(() => {
  useVaultStore.getState().clear()
  useVaultStore.getState().setPayload(payload({}, [credential()]))
})

afterEach(() => {
  // 轻提示挂在 document.body 上，不清理会串到下一个用例。
  message.destroy()
  useVaultStore.getState().clear()
})

describe('ImportPanel', () => {
  it('覆盖导入保留当前 vaultId 与名称选择，并展示统计', async () => {
    const incoming = payload({ id: 'vault-import', name: '导入库' }, [
      credential({ id: 'cred-import', name: '导入站点' })
    ])
    const api = installApi(incoming)
    render(<ImportPanel />)

    await decryptFile()
    expect(screen.getByText('凭据 1 条 · 账号项 1 个 · 图片 0 张')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: /保留当前密码库名称/ }))
    fireEvent.click(screen.getByText('应用导入'))

    const result = await screen.findByTestId('import-result')
    expect(result.textContent).toContain('新增 1 条')
    expect(api.vault.createSafetyBackup).toHaveBeenCalledTimes(1)

    const saved = vi.mocked(api.vault.save).mock.calls[0][0] as { payload: VaultPayload }
    expect(saved.payload.vault.id).toBe('vault-current')
    expect(saved.payload.vault.name).toBe('当前密码库')
    expect(saved.payload.credentials.map((entry) => entry.id)).toEqual(['cred-import'])
    expect(useVaultStore.getState().payload?.credentials[0].id).toBe('cred-import')
    expect(document.body.textContent).not.toContain('current-secret')
  })

  it('合并冲突使用“全部使用导入”后保留当前 ID 并更新账号密码', async () => {
    const incoming = payload({ id: 'vault-import', name: '导入库' }, [
      credential({
        id: 'cred-import',
        name: '示例站点（新）',
        items: [
          {
            passwordHistory: [],
            id: 'item-import',
            name: '主号',
            username: 'USER@example.test',
            password: 'imported-secret',
            notes: '',
            isDefault: true,
            createdAt: NOW,
            updatedAt: NOW
          }
        ]
      }),
      credential({
        id: 'cred-new',
        name: '新站点',
        url: 'https://new.example.test/',
        items: []
      })
    ])
    const api = installApi(incoming)
    render(<ImportPanel />)

    await decryptFile()
    fireEvent.click(screen.getByRole('radio', { name: '合并到当前密码库' }))
    expect(await screen.findByTestId('import-conflicts')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '全部使用导入' }))
    fireEvent.click(screen.getByText('应用导入'))

    const result = await screen.findByTestId('import-result')
    expect(result.textContent).toContain('覆盖 1 条')
    expect(result.textContent).toContain('新增 1 条')

    const saved = vi.mocked(api.vault.save).mock.calls[0][0] as { payload: VaultPayload }
    const merged = saved.payload.credentials.find((entry) => entry.id === 'cred-current')
    expect(merged?.name).toBe('示例站点（新）')
    expect(merged?.items[0].password).toBe('imported-secret')
    expect(saved.payload.credentials).toHaveLength(2)
    expect(document.body.textContent).not.toContain('imported-secret')
  })

  it('同源备份选择合并时阻断，不创建备份也不保存', async () => {
    const incoming = payload({}, [credential({ id: 'cred-import' })])
    const api = installApi(incoming)
    render(<ImportPanel />)

    await decryptFile()
    fireEvent.click(screen.getByRole('radio', { name: '合并到当前密码库' }))
    expect(await screen.findByTestId('import-same-vault')).toHaveTextContent(
      '这是当前密码库自身的备份，建议使用覆盖'
    )

    fireEvent.click(screen.getByText('应用导入'))
    expect(api.vault.createSafetyBackup).not.toHaveBeenCalled()
    expect(api.vault.save).not.toHaveBeenCalled()
  })

  it('同源备份覆盖需要额外确认', async () => {
    const incoming = payload({}, [credential({ id: 'cred-import' })])
    const api = installApi(incoming)
    render(<ImportPanel />)

    await decryptFile()
    fireEvent.click(screen.getByText('应用导入'))
    await screen.findByText('这是当前密码库自身的备份，请确认后再覆盖')
    expect(api.vault.createSafetyBackup).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('checkbox', { name: /仍要覆盖/ }))
    fireEvent.click(screen.getByText('应用导入'))
    await screen.findByTestId('import-result')
    expect(api.vault.save).toHaveBeenCalledTimes(1)
  })

  it('导入前备份失败时中止且不保存', async () => {
    const incoming = payload({ id: 'vault-import', name: '导入库' }, [
      credential({ id: 'cred-import' })
    ])
    const api = installApi(incoming, {
      vault: {
        createSafetyBackup: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'E_SAVE_FAILED', message: '保存失败' }
        }))
      }
    })
    render(<ImportPanel />)

    await decryptFile()
    fireEvent.click(screen.getByText('应用导入'))

    await screen.findByText('导入前备份失败，已取消导入：保存失败')
    expect(api.vault.save).not.toHaveBeenCalled()
    expect(useVaultStore.getState().payload?.vault.id).toBe('vault-current')
  })

  it('CSV 来源只提供合并策略，不提供覆盖', async () => {
    const incoming = externalResult([credential({ id: 'cred-csv', name: 'CSV 站点' })])
    installApi(payload({}, [credential()]), {}, incoming)
    render(<ImportPanel />)

    await parseCsv()
    await screen.findByText('解析结果')

    expect(screen.queryByRole('radio', { name: '覆盖当前密码库' })).not.toBeInTheDocument()
    expect(screen.getByText('第三方导入只合并到当前密码库')).toBeInTheDocument()
  })

  it('CSV 预览展示凭据、账号项与失败行数', async () => {
    const incoming = externalResult(
      [credential({ id: 'cred-csv' })],
      [{ line: 4, reason: 'E_IMPORT_ROW_FIELDS' }]
    )
    installApi(payload({}, [credential()]), {}, incoming)
    render(<ImportPanel />)

    await parseCsv()

    expect(await screen.findByText('解析结果')).toBeInTheDocument()
    expect(screen.getByText(/凭据 1 条 · 账号项 1 个 · 失败 1 行/)).toBeInTheDocument()
    expect(screen.getByTestId('import-failures')).toHaveTextContent('字段数量与表头不一致')
    expect(screen.getByTestId('import-failures')).toHaveTextContent('4')
  })

  it('CSV 预览与失败清单不含秘密', async () => {
    const incoming = externalResult(
      [
        credential({
          id: 'cred-csv',
          name: 'CSV 站点',
          url: 'https://csv.example.test/',
          notes: 'csv-note-plaintext',
          items: [
            {
              passwordHistory: [],
              id: 'item-csv',
              name: '主号',
              username: 'csv-user@example.test',
              password: 'csv-secret',
              notes: '',
              isDefault: true,
              createdAt: NOW,
              updatedAt: NOW
            }
          ]
        })
      ],
      [{ line: 4, reason: 'E_IMPORT_ROW_FIELDS' }]
    )
    installApi(payload({}, [credential()]), {}, incoming)
    render(<ImportPanel />)

    await parseCsv()
    await screen.findByText('解析结果')

    expect(document.body.textContent).not.toContain('csv-secret')
    expect(document.body.textContent).not.toContain('current-secret')
    expect(document.body.textContent).not.toContain('csv-note-plaintext')
  })

  it('CSV 导入默认保留当前，冲突未修改时按跳过处理并展示失败行数', async () => {
    const incoming = externalResult(
      [
        credential({
          id: 'cred-csv',
          name: '示例站点（CSV）',
          items: [
            {
              passwordHistory: [],
              id: 'item-csv',
              name: '主号',
              username: 'user@example.test',
              password: 'csv-secret',
              notes: '',
              isDefault: true,
              createdAt: NOW,
              updatedAt: NOW
            }
          ]
        })
      ],
      [{ line: 5, reason: 'E_IMPORT_ROW_FIELDS' }]
    )
    const api = installApi(payload({}, [credential()]), {}, incoming)
    render(<ImportPanel />)

    await parseCsv()
    await screen.findByTestId('import-conflicts')
    fireEvent.click(screen.getByText('应用导入'))

    const result = await screen.findByTestId('import-result')
    expect(result.textContent).toContain('跳过 1 条')
    expect(result.textContent).toContain('失败 1 行')

    const saved = vi.mocked(api.vault.save).mock.calls[0][0] as { payload: VaultPayload }
    expect(saved.payload.credentials[0].items[0].password).toBe('current-secret')
    expect(document.body.textContent).not.toContain('csv-secret')
  })

  it('CSV 全部行失败时提示没有可导入数据且不进入预览', async () => {
    installApi(
      payload({}, [credential()]),
      {},
      {
        payload: payload({}, []),
        stats: { credentials: 0, items: 0, images: 0 },
        failures: [{ line: 2, reason: 'E_IMPORT_ROW_FIELDS' }],
        failedRows: 1,
        imageFailures: [],
        source: 'chrome',
        sourceOverridden: false
      }
    )
    render(<ImportPanel />)

    await parseCsv()

    expect(await screen.findByText('没有可导入的数据')).toBeInTheDocument()
    expect(screen.queryByText('解析结果')).not.toBeInTheDocument()
    expect(screen.getByTestId('import-failures')).toHaveTextContent('字段数量与表头不一致')
  })

  it('CSV 不支持的格式显示固定错误且不进入预览', async () => {
    installApi(payload({}, [credential()]), {
      vault: {
        parseExternalImport: vi.fn(async () => ({
          ok: false as const,
          error: {
            code: 'E_IMPORT_UNSUPPORTED_FORMAT',
            message: ERROR_MESSAGES.E_IMPORT_UNSUPPORTED_FORMAT
          }
        }))
      }
    })
    render(<ImportPanel />)

    await parseCsv()

    expect(await screen.findByText(ERROR_MESSAGES.E_IMPORT_UNSUPPORTED_FORMAT)).toBeInTheDocument()
    expect(screen.queryByText('解析结果')).not.toBeInTheDocument()
  })

  it('展示识别出的来源与被丢弃字段说明', async () => {
    const incoming = externalResult([credential({ id: 'cred-bw', name: 'Bitwarden 站点' })])
    installApi(
      payload({}, [credential()]),
      {},
      {
        ...incoming,
        source: 'bitwarden' as const,
        sourceOverridden: false
      }
    )
    render(<ImportPanel />)

    await parseCsv()

    const note = await screen.findByTestId('import-source-note')
    expect(note).toHaveTextContent('识别来源：Bitwarden')
    expect(note).toHaveTextContent('card 与 identity 记录专用字段、TOTP 与自定义字段不会被导入')
  })

  it('手选来源后按手选值重新解析', async () => {
    const incoming = externalResult([credential({ id: 'cred-lp', name: 'LastPass 站点' })])
    const api = installApi(
      payload({}, [credential()]),
      {},
      {
        ...incoming,
        source: 'firefox' as const,
        sourceOverridden: true
      }
    )
    render(<ImportPanel />)

    await selectCsvSource()
    fireEvent.click(screen.getByRole('button', { name: /选择 CSV 文件/ }))
    await screen.findByText('C:/backup/x.csv')

    const combobox = screen.getByRole('combobox', { name: '导入来源' })
    fireEvent.mouseDown(combobox.parentElement as HTMLElement)
    fireEvent.click(await screen.findByTitle('Firefox'))
    fireEvent.click(screen.getByRole('button', { name: /解析并预览/ }))

    await screen.findByTestId('import-source-note')
    expect(api.vault.parseExternalImport).toHaveBeenCalledWith({
      path: 'C:/backup/x.csv',
      source: 'firefox'
    })
    expect(screen.getByTestId('import-source-note')).toHaveTextContent('已按手动指定')
  })

  it('自动识别时以 undefined 来源调用解析', async () => {
    const incoming = externalResult([credential({ id: 'cred-ch', name: 'Chrome 站点' })])
    const api = installApi(payload({}, [credential()]), {}, incoming)
    render(<ImportPanel />)

    await parseCsv()

    expect(api.vault.parseExternalImport).toHaveBeenCalledWith({
      path: 'C:/backup/x.csv',
      source: undefined
    })
  })
})

describe('导入面板默认值与导入后锁定', () => {
  it('打开导入页时默认选中 CSV 导入', () => {
    installApi(payload({}, [credential()]))
    render(<ImportPanel />)

    expect(screen.getByRole('radio', { name: /CSV 文件/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /本应用导出的 \.vault/ })).not.toBeChecked()
    expect(screen.getByRole('button', { name: /选择 CSV 文件/ })).toBeInTheDocument()
  })

  it('导入成功后应用导入按钮被禁用，不能重复导入', async () => {
    const incoming = externalResult([credential({ id: 'cred-once', name: '一次导入' })])
    const api = installApi(payload({}, [credential()]), {}, incoming)
    render(<ImportPanel />)

    await parseCsv()
    const apply = (await screen.findByText('应用导入')).closest('button')
    if (!apply) throw new Error('应用导入按钮不存在')
    fireEvent.click(apply)
    await screen.findByTestId('import-result')

    const disabled = screen.getByText('本次导入已完成').closest('button')
    expect(disabled).toBeDisabled()

    // 重新选择文件也不会重新启用。
    fireEvent.click(screen.getByRole('button', { name: /选择 CSV 文件/ }))
    await screen.findByText('C:/backup/x.csv')
    expect(screen.getByText('本次导入已完成').closest('button')).toBeDisabled()
    expect(api.vault.save).toHaveBeenCalledTimes(1)
  })

  it('图标被跳过的行单独列出，凭据仍会导入', async () => {
    const incoming = externalResult([credential({ id: 'cred-icon', name: '带图标站点' })])
    installApi(
      payload({}, [credential()]),
      {},
      {
        ...incoming,
        imageFailures: [
          { line: 2, reason: 'E_IMPORT_ICON_SKIPPED' },
          { line: 3, reason: 'E_IMPORT_ICON_SKIPPED' }
        ]
      }
    )
    render(<ImportPanel />)

    await parseCsv()

    const table = await screen.findByTestId('import-image-failures')
    expect(table).toHaveTextContent('图标未导入 2 行（凭据本身仍会导入）')
    expect(table).toHaveTextContent('图标文件缺失、无法读取或格式不支持，已跳过该图标')
  })
})

describe('导入页的 CSV 模板入口', () => {
  it('模板区显示在最上方，且在来源选择之前', () => {
    installApi(payload({}, []))
    render(<ImportPanel />)

    const template = screen.getByText('CSV 导入模板')
    const warning = screen.getByText('CSV 是明文文件')
    const sourceRadio = screen.getByText('本应用导出的 .vault')
    expect(template.compareDocumentPosition(warning)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(template.compareDocumentPosition(sourceRadio)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.getByRole('button', { name: /导出 CSV 模板/ })).toBeInTheDocument()
  })

  it('导入来源切到 .vault 时模板区仍然显示', () => {
    installApi(payload({}, []))
    render(<ImportPanel />)

    fireEvent.click(screen.getByRole('radio', { name: '本应用导出的 .vault' }))

    expect(screen.getByText('CSV 导入模板')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /导出 CSV 模板/ })).toBeInTheDocument()
  })

  it('导出成功后显示保存路径并给出吐司提示', async () => {
    const api = installApi(payload({}, []))
    render(<ImportPanel />)

    fireEvent.click(screen.getByRole('button', { name: /导出 CSV 模板/ }))

    await screen.findByText('C:/backup/钥匣导入模板.csv')
    await screen.findByText('模板已导出，填写后可在此导入')
    expect(api.vault.exportImportTemplate).toHaveBeenCalledTimes(1)
  })

  it('用户取消保存对话框时不显示路径也不弹吐司', async () => {
    const api = installApi(payload({}, []), {
      vault: {
        exportImportTemplate: vi.fn(async () => ({ ok: true as const, data: { path: null } }))
      }
    })
    render(<ImportPanel />)

    const toastsBefore = screen.queryAllByText('模板已导出，填写后可在此导入').length
    fireEvent.click(screen.getByRole('button', { name: /导出 CSV 模板/ }))

    await vi.waitFor(() => expect(api.vault.exportImportTemplate).toHaveBeenCalled())
    expect(screen.getByText('尚未导出模板')).toBeInTheDocument()
    expect(screen.queryAllByText('模板已导出，填写后可在此导入')).toHaveLength(toastsBefore)
  })

  it('导出失败时用吐司展示固定错误', async () => {
    installApi(payload({}, []), {
      vault: {
        exportImportTemplate: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'E_EXPORT_FAILED', message: '导出失败' }
        }))
      }
    })
    render(<ImportPanel />)

    fireEvent.click(screen.getByRole('button', { name: /导出 CSV 模板/ }))

    await screen.findByText('导出失败')
  })
})
