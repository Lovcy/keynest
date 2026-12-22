import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { arch, cpus, platform, release, totalmem } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { SEARCH_DEBOUNCE_MS } from '../../shared/search'
import type { ImageAsset } from '../../shared/types/vault'
import { launchApp } from './app-fixture'
import { createVault, fakePassword } from './helpers'

declare global {
  interface Window {
    __pwHomeMeasured?: number
    __pwSearchMeasured?: number
  }
}

const CREDENTIAL_COUNT = 500
const ITEM_COUNT = 1000
const RUNS = 3

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const PNG_BYTES = Buffer.from(PNG_BASE64, 'base64')
const PNG_SHA256 = createHash('sha256').update(PNG_BYTES).digest('hex')

function median(values: readonly number[]): number {
  const sorted = [...values].sort((first, second) => first - second)
  return sorted[Math.floor(sorted.length / 2)]
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

test('500 条凭据性能基准', async () => {
  const app = await launchApp()
  try {
    const password = fakePassword()
    const vaultPath = app.pathFor('benchmark.vault')
    await createVault(app, { path: vaultPath, name: '性能基准库', password })

    await app.page.getByRole('button', { name: /^锁\s*定$/ }).click()
    await expect(app.page.getByPlaceholder('输入主密码')).toBeVisible()

    const image: ImageAsset = {
      id: PNG_SHA256,
      mime: 'image/png',
      size: PNG_BYTES.byteLength,
      sha256: PNG_SHA256,
      data: PNG_BASE64,
      createdAt: new Date().toISOString()
    }

    const dataset = await app.page.evaluate(
      async ({ masterPassword, path, benchmarkImage }) => {
        const unlocked = await window.workbench.vault.unlock({ password: masterPassword })
        if (!unlocked.ok) throw new Error(`unlock failed: ${unlocked.error.code}`)
        const payload = unlocked.data.payload
        const now = new Date().toISOString()
        const tags = Array.from({ length: 5 }, (_, index) => ({
          id: crypto.randomUUID(),
          name: `基准标签 ${index + 1}`
        }))
        payload.tags.push(...tags)
        payload.images[benchmarkImage.id] = benchmarkImage
        const categoryIds = payload.categories.map((category) => category.id)

        payload.credentials = Array.from({ length: 500 }, (_, index) => {
          const sequence = index + 1
          const serial = String(sequence).padStart(3, '0')
          const makeItem = (
            suffix: string
          ): (typeof payload.credentials)[number]['items'][number] => ({
            id: crypto.randomUUID(),
            name: suffix,
            username: `bench${serial}${suffix === '主账号' ? 'a' : 'b'}@example.test`,
            password: `Bench-${crypto.randomUUID()}`,
            notes: `基准假密码 ${serial}-${suffix}`,
            isDefault: suffix === '主账号',
            createdAt: now,
            updatedAt: now
          })

          return {
            id: crypto.randomUUID(),
            name: `性能凭据 ${serial}`,
            type: sequence % 10 === 0 ? 'email' : 'website',
            url: `https://site${serial}.example.test/login`,
            typeFields: {},
            imageId: sequence <= 25 ? benchmarkImage.id : null,
            categoryId: categoryIds.length > 0 ? categoryIds[index % categoryIds.length] : null,
            tagIds: [tags[index % tags.length].id, tags[(index + 1) % tags.length].id],
            notes: `基准测试 ${serial} 的备注，仅用于性能测量。`,
            favorite: false,
            pinned: false,
            items: [makeItem('主账号'), makeItem('备用账号')],
            createdAt: now,
            updatedAt: now,
            lastUsedAt: null
          }
        })
        payload.vault.updatedAt = now

        const saved = await window.workbench.vault.save({ payload })
        if (!saved.ok) throw new Error(`save failed: ${saved.error.code}`)
        const closed = await window.workbench.vault.close()
        if (!closed.ok) throw new Error(`close failed: ${closed.error.code}`)
        const opened = await window.workbench.vault.open({ path })
        if (!opened.ok) throw new Error(`open failed: ${opened.error.code}`)

        return {
          credentials: payload.credentials.length,
          items: payload.credentials.reduce(
            (total, credential) => total + credential.items.length,
            0
          ),
          categories: payload.categories.length,
          tags: payload.tags.length,
          images: Object.keys(payload.images).length
        }
      },
      { masterPassword: password, path: vaultPath, benchmarkImage: image }
    )

    expect(dataset).toEqual({
      credentials: CREDENTIAL_COUNT,
      items: ITEM_COUNT,
      categories: expect.any(Number),
      tags: 5,
      images: 1
    })
    expect(dataset.categories).toBeGreaterThan(0)
    await expect(app.page.getByPlaceholder('输入主密码')).toBeVisible()

    const iterations: Array<{
      run: number
      homeMs: number
      searchMs: number
      resultCount: number
    }> = []

    for (let run = 1; run <= RUNS; run += 1) {
      await app.page.evaluate(
        ({ runIndex, debounceMs }) => {
          window.__pwHomeMeasured = 0
          window.__pwSearchMeasured = 0
          const unlockMark = `pw-bench-unlock-${runIndex}`
          const searchMark = `pw-bench-search-${runIndex}`

          const watchForHome = (): void => {
            const homeObserver = new MutationObserver(() => {
              const card = document.querySelector(
                '[data-testid="all-credentials"] [data-testid="credential-card"]'
              )
              if (!card) return
              homeObserver.disconnect()
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  window.__pwHomeMeasured = performance.measure(
                    `pw-bench-home-${runIndex}`,
                    unlockMark
                  ).duration
                })
              })
            })
            homeObserver.observe(document.body, { childList: true, subtree: true })
          }

          const watchForSearch = (): void => {
            const searchObserver = new MutationObserver(() => {
              const section = document.querySelector('[data-testid="all-credentials"]')
              if (!section) return
              if (!(section.textContent ?? '').includes('搜索结果')) return
              if (!section.querySelector('[data-testid="credential-card"]')) return
              searchObserver.disconnect()
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  window.__pwSearchMeasured = performance.measure(
                    `pw-bench-search-${runIndex}`,
                    searchMark
                  ).duration
                })
              })
            })
            searchObserver.observe(document.body, { childList: true, subtree: true })
          }

          const unlockButton = [...document.querySelectorAll('button')].find(
            (candidate) => (candidate.textContent ?? '').replace(/\s+/g, '') === '解锁密码库'
          )
          if (!unlockButton) throw new Error('unlock button missing')
          unlockButton.addEventListener(
            'click',
            () => {
              performance.mark(unlockMark)
              watchForHome()
            },
            { capture: true, once: true }
          )

          type Timer = (handler: TimerHandler, timeout?: number, ...args: unknown[]) => number
          const originalSetTimeout = window.setTimeout as unknown as Timer
          window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
            if (timeout === debounceMs && typeof handler === 'function') {
              return originalSetTimeout(() => {
                performance.mark(searchMark)
                watchForSearch()
                handler(...args)
              }, timeout)
            }
            return originalSetTimeout(handler, timeout, ...args)
          }) as unknown as typeof window.setTimeout
        },
        { runIndex: run, debounceMs: SEARCH_DEBOUNCE_MS }
      )

      await app.page.getByPlaceholder('输入主密码').fill(password)
      await app.page.getByRole('button', { name: '解锁密码库' }).click()
      await app.page.waitForFunction(() => (window.__pwHomeMeasured ?? 0) > 0)

      const firstCard = app.page
        .locator('[data-testid="all-credentials"] [data-testid="credential-card"]')
        .first()
      await expect(firstCard).toBeVisible()

      const homeMs = await app.page.evaluate(() => {
        if (!window.__pwHomeMeasured) throw new Error('home measurement missing')
        return window.__pwHomeMeasured
      })

      if (run === 1) {
        await app.page.evaluate(() => {
          const scroller = document.querySelector('.vault-main')
          if (scroller) scroller.scrollTop = scroller.scrollHeight
        })
        await app.page.waitForFunction(() => {
          const indexes = [...document.querySelectorAll('[data-index]')].map((row) =>
            Number(row.getAttribute('data-index'))
          )
          return indexes.length > 0 && Math.max(...indexes) >= 150
        })
        const virtualizationCheck = await app.page.evaluate(() => {
          const indexes = [...document.querySelectorAll('[data-index]')].map((row) =>
            Number(row.getAttribute('data-index'))
          )
          return {
            renderedRows: indexes.length,
            maxRowIndex: Math.max(...indexes),
            cardCount: document.querySelectorAll('[data-testid="credential-card"]').length
          }
        })
        expect(virtualizationCheck.maxRowIndex).toBeGreaterThanOrEqual(150)
        expect(virtualizationCheck.renderedRows).toBeLessThanOrEqual(20)
        expect(virtualizationCheck.cardCount).toBeGreaterThan(0)
        await app.page.evaluate(() => {
          const scroller = document.querySelector('.vault-main')
          if (scroller) scroller.scrollTop = 0
        })
      }

      const query = `性能凭据 ${String(249 + run).padStart(3, '0')}`
      await app.page.getByLabel('搜索凭据').fill(query)
      await app.page.waitForFunction(() => (window.__pwSearchMeasured ?? 0) > 0)
      await expect(app.page.getByRole('heading', { name: '搜索结果' })).toBeVisible()
      await expect(app.page.getByText(query, { exact: true }).first()).toBeVisible()

      const searchMs = await app.page.evaluate(() => {
        if (!window.__pwSearchMeasured) throw new Error('search measurement missing')
        return window.__pwSearchMeasured
      })
      const resultCount = await app.page
        .locator('[data-testid="all-credentials"] [data-testid="credential-card"]')
        .count()

      iterations.push({
        run,
        homeMs: round(homeMs),
        searchMs: round(searchMs),
        resultCount
      })

      await app.page.getByRole('button', { name: /^锁\s*定$/ }).click()
      await expect(app.page.getByPlaceholder('输入主密码')).toBeVisible()
    }

    const homeMedianMs = round(median(iterations.map((iteration) => iteration.homeMs)))
    const searchMedianMs = round(median(iterations.map((iteration) => iteration.searchMs)))
    const homePass = homeMedianMs <= 500
    const searchPass = searchMedianMs <= 50

    const appVersions = await app.electron.evaluate(({ app: electronApp }) => ({
      appVersion: electronApp.getVersion(),
      electronVersion: process.versions.electron,
      chromeVersion: process.versions.chrome
    }))
    const cpuList = cpus()

    const report = {
      generatedAt: new Date().toISOString(),
      target: { homeMs: 500, searchMs: 50 },
      dataset,
      environment: {
        platform: platform(),
        release: release(),
        arch: arch(),
        cpu: cpuList[0]?.model ?? 'unknown',
        cpuCount: cpuList.length,
        totalMemoryGb: Math.round((totalmem() / 1024 ** 3) * 10) / 10,
        nodeVersion: process.version,
        ...appVersions
      },
      method: {
        home: '点击“解锁密码库”到“全部凭据”首张卡片插入并完成两帧渲染（含解锁）',
        search: `搜索输入防抖 ${SEARCH_DEBOUNCE_MS}ms 触发到结果卡片插入并完成两帧渲染`
      },
      iterations,
      summary: {
        homeMedianMs,
        searchMedianMs,
        homePass,
        searchPass
      },
      decision: {
        virtualization: 'introduced',
        package: '@tanstack/react-virtual',
        reason:
          homePass && searchPass
            ? '全量渲染首轮未达标且纯搜索层约 2ms，确认瓶颈在列表渲染；引入窗口滚动虚拟化后本报告复测达标。'
            : '已引入窗口滚动虚拟化，但本次复测仍未达标，需继续优化。'
      }
    }

    const docsDir = join(process.cwd(), 'docs')
    await mkdir(docsDir, { recursive: true })
    await writeFile(
      join(docsDir, 'benchmark-report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf8'
    )

    console.log('Benchmark report written to docs/benchmark-report.json')
    console.log(JSON.stringify(report.summary, null, 2))
  } finally {
    await app.close()
  }
})
