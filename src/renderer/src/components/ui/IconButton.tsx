import { Button, Tooltip } from 'antd'
import type { ButtonProps, TooltipProps } from 'antd'
import { forwardRef } from 'react'
import type { ReactNode } from 'react'

export interface IconButtonProps extends Omit<
  ButtonProps,
  'children' | 'icon' | 'type' | 'aria-label'
> {
  /** 悬停提示，只写动作名，例如“收藏”“取消收藏” */
  tooltip: string
  /** 读屏名称；默认与 tooltip 相同，列表场景可补上条目名称 */
  label?: string
  icon: ReactNode
  placement?: TooltipProps['placement']
  /** 开关类按钮的开启态：图标转为黄铜色 */
  active?: boolean
}

/** 统一的图标按钮：32px 点击区、圆角悬停底、AntD Tooltip 提示（不使用原生 title）。 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { tooltip, label, icon, placement = 'top', active = false, className = '', ...buttonProps },
  ref
) {
  return (
    <Tooltip title={tooltip} placement={placement} mouseEnterDelay={0.3}>
      <Button
        {...buttonProps}
        ref={ref}
        type="text"
        icon={icon}
        aria-label={label ?? tooltip}
        aria-pressed={active || undefined}
        className={`icon-action-button${active ? ' is-active' : ''} ${className}`.trim()}
      />
    </Tooltip>
  )
})
