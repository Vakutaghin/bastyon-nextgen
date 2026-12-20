import { safeDecode } from '@/helpers/content/safe-decode'

/** Все обязательные теги, хотя бы один из альтернативных и ни одного исключенного. */
export function tagMatcher(required: string[], alternatives: string[], excluded: string[]) {
  const lower = (tag: string) => tag.toLowerCase()
  const every = [...new Set(required.map(lower))]
  const any = new Set(alternatives.map(lower))
  const blocked = new Set(excluded.map(lower))
  return (raw: string[]) => {
    const tags = Array.isArray(raw) ? raw.map((tag) => safeDecode(tag).toLowerCase()) : []
    return (
      !tags.some((tag) => blocked.has(tag)) &&
      every.every((tag) => tags.includes(tag)) &&
      (!any.size || tags.some((tag) => any.has(tag)))
    )
  }
}
