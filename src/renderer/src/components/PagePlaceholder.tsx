import { Tag, Typography } from 'antd'

export interface PagePlaceholderProps {
  title: string
  description: string
}

export function PagePlaceholder({ title, description }: PagePlaceholderProps) {
  return (
    <main className="page-placeholder">
      <Typography.Title level={2}>{title}</Typography.Title>
      <Typography.Paragraph type="secondary">{description}</Typography.Paragraph>
      <Tag color="blue">框架占位 · 待实现</Tag>
    </main>
  )
}
