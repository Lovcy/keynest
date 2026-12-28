// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { StarOutlined } from '@ant-design/icons'
import { describe, expect, it, vi } from 'vitest'
import { IconButton } from '../../../renderer/src/components/ui/IconButton'

describe('IconButton', () => {
  it('默认以 tooltip 文案作为读屏名称', () => {
    render(<IconButton tooltip="收藏" icon={<StarOutlined />} />)

    const button = screen.getByRole('button', { name: '收藏' })
    expect(button).toHaveClass('icon-action-button')
    expect(button).not.toHaveAttribute('title')
  })

  it('提供 label 时读屏名称使用 label', () => {
    render(<IconButton tooltip="收藏" label="收藏 示例凭据" icon={<StarOutlined />} />)

    expect(screen.getByRole('button', { name: '收藏 示例凭据' })).toBeInTheDocument()
  })

  it('悬停时用 AntD Tooltip 展示提示文案', async () => {
    render(<IconButton tooltip="置顶" icon={<StarOutlined />} />)

    fireEvent.mouseEnter(screen.getByRole('button', { name: '置顶' }))

    const tooltip = await screen.findByRole('tooltip')
    expect(tooltip).toHaveTextContent('置顶')
  })

  it('开启态标记 aria-pressed 与高亮类名', () => {
    render(<IconButton tooltip="取消收藏" icon={<StarOutlined />} active />)

    const button = screen.getByRole('button', { name: '取消收藏' })
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveClass('is-active')
  })

  it('点击触发回调', () => {
    const onClick = vi.fn()
    render(<IconButton tooltip="打开网站" icon={<StarOutlined />} onClick={onClick} />)

    fireEvent.click(screen.getByRole('button', { name: '打开网站' }))

    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
