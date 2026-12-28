/** WCAG 相对亮度与对比度计算；只处理 `#rgb` / `#rrggbb`。 */
function parseHexColor(hex: string): [number, number, number] {
  const value = hex.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    return [
      Number.parseInt(value[0] + value[0], 16),
      Number.parseInt(value[1] + value[1], 16),
      Number.parseInt(value[2] + value[2], 16)
    ]
  }
  if (/^[0-9a-fA-F]{6}$/.test(value)) {
    return [
      Number.parseInt(value.slice(0, 2), 16),
      Number.parseInt(value.slice(2, 4), 16),
      Number.parseInt(value.slice(4, 6), 16)
    ]
  }
  throw new Error(`unsupported color: ${hex}`)
}

function linearize(channel: number): number {
  const normalized = channel / 255
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
}

/** WCAG 2.x 相对亮度；输入为 `#rgb` 或 `#rrggbb`。 */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexColor(hex)
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

/** 对比度比值，范围 1–21；与参数顺序无关。 */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground)
  const b = relativeLuminance(background)
  const lighter = Math.max(a, b)
  const darker = Math.min(a, b)
  return (lighter + 0.05) / (darker + 0.05)
}
