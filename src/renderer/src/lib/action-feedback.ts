export function getCopySuccessMessage(label: string, clearSeconds: number): string {
  if (clearSeconds === 0) return `${label}已复制；剪贴板不会自动清除，请手动清理`
  return `${label}已复制，${clearSeconds} 秒后自动清除`
}

export function getFavoriteMessage(name: string, favorite: boolean): string {
  return favorite ? `已收藏「${name}」` : `已取消收藏「${name}」`
}

export const ACTION_MESSAGES = {
  openUrlSuccess: '已在默认浏览器中打开网站',
  quickLoginSuccess: '已打开网站并复制账号，请手动粘贴登录',
  copyFailed: '无法访问系统剪贴板',
  openUrlFailed: '无法打开网站，请检查系统默认浏览器',
  clipboardCleared: '剪贴板内容已自动清除',
  clipboardClearFailed: '无法自动清除剪贴板，请手动清理'
} as const
