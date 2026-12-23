export interface TaxonomyNamedItem {
  id: string
  name: string
}

export const TAXONOMY_NAME_MAX_LENGTH = 32

/** 分类/标签判重键：NFKC、去首尾空白、忽略大小写。 */
export function normalizeTaxonomyName(name: string): string {
  return name.trim().normalize('NFKC').toLowerCase()
}

export function sanitizeTaxonomyName(name: string): string {
  return name.trim().normalize('NFKC')
}

export function isValidTaxonomyName(name: string): boolean {
  const trimmed = name.trim()
  return trimmed.length >= 1 && trimmed.length <= TAXONOMY_NAME_MAX_LENGTH
}

export function hasDuplicateTaxonomyName(
  items: TaxonomyNamedItem[],
  name: string,
  excludeId?: string
): boolean {
  const key = normalizeTaxonomyName(name)
  return items.some((item) => item.id !== excludeId && normalizeTaxonomyName(item.name) === key)
}
