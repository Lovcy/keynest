import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
})

interface TestScope {
  matchMedia?: (query: string) => unknown
  ResizeObserver?: unknown
  scrollTo?: (...args: unknown[]) => void
}

const scope = globalThis as unknown as TestScope & { window?: TestScope }

if (scope.window) {
  if (!scope.window.matchMedia) {
    scope.window.matchMedia = (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false
    })
  }

  if (!scope.ResizeObserver) {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  }

  scope.window.scrollTo = () => undefined
}
