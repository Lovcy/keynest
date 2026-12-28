// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { ConfigProvider, Tag } from 'antd'
import { describe, expect, it } from 'vitest'
import { uiTokens, workbenchTheme } from '../../../renderer/src/theme/tokens'

/**
 * 回归测试：antd 默认由 colorSuccess 推导 colorSuccessBg，会得到 #afbab2 这类灰绿，
 * 而不是设计系统里的淡绿。状态标签的底色/边框必须显式取设计 Token。
 */
describe('状态标签配色', () => {
  it('success / warning / error 标签使用设计 Token 的淡色底与边框', () => {
    render(
      <ConfigProvider theme={workbenchTheme}>
        <Tag color="success">已注册</Tag>
        <Tag color="warning">未注册</Tag>
        <Tag color="error">不一致</Tag>
      </ConfigProvider>
    )

    const injected = Array.from(document.querySelectorAll('style'))
      .map((node) => node.textContent ?? '')
      .join('\n')

    const rules: Record<string, string> = {
      'ant-tag-success': `.ant-tag-success{color:${uiTokens.color.success};background:${uiTokens.color.successBg};border-color:${uiTokens.color.successBorder}}`,
      'ant-tag-warning': `.ant-tag-warning{color:${uiTokens.color.warning};background:${uiTokens.color.warningBg};border-color:${uiTokens.color.warningBorder}}`,
      'ant-tag-error': `.ant-tag-error{color:${uiTokens.color.danger};background:${uiTokens.color.dangerBg};border-color:${uiTokens.color.dangerBorder}}`
    }

    const normalize = (value: string) => value.replace(/[;\s]/g, '').toLowerCase()
    for (const [name, expected] of Object.entries(rules)) {
      const actual = injected.match(new RegExp(`\\.${name}\\{[^}]*\\}`))?.[0] ?? ''
      expect(normalize(actual)).toBe(normalize(expected))
    }
  })
})
