/** Недавние теги автора идут перед трендами. Совпадения по началу слова
 * выше вхождений. По умолчанию оставляем всё облако доступным для прокрутки. */
export function filterTagSuggestions(
  cloud: string[],
  query: string,
  selected: string[],
  limit: number = cloud.length
): string[] {
  const q = query.trim().toLowerCase()
  const seen = new Set(selected.map((t) => t.toLowerCase()))

  const starts: string[] = []
  const contains: string[] = []
  for (const tag of cloud) {
    if (!tag) continue
    const lower = tag.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    if (lower.startsWith(q)) starts.push(tag)
    else if (lower.includes(q)) contains.push(tag)
  }
  return [...starts, ...contains].slice(0, limit)
}

/** Подсказка не выбрана: Enter добавляет набранное слово. */
export const NO_ACTIVE_SUGGESTION = -1

/**
 * Что добавить по Enter. Подсказка — только если человек сам выбрал её
 * стрелками; иначе набранное слово. Раньше первая подсказка была выбрана
 * заранее: «vue» превращался в «vuejs», а Enter в пустом поле добавлял
 * случайный трендовый тег (N16).
 */
export function resolveTagOnEnter(
  suggestions: string[],
  activeIndex: number,
  typed: string
): string | null {
  const picked = activeIndex >= 0 ? suggestions[activeIndex] : undefined
  if (picked) return picked
  return typed.trim() ? typed : null
}
