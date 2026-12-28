import { describe, expect, it } from 'vitest'
import { resolveTheme } from '../../../renderer/src/theme/resolve-theme'

describe('resolveTheme', () => {
  it.each([
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['system', false, 'light'],
    ['system', true, 'dark']
  ] as const)('%s + 系统深色=%s → %s', (preference, systemPrefersDark, expected) => {
    expect(resolveTheme(preference, systemPrefersDark)).toBe(expected)
  })
})
