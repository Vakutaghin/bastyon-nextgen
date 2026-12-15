import { computed, ref } from 'vue'
import { normalizeTag, TAG_SEPARATORS } from '@/features/posts/post-tags'
import type { Category } from '@/features/feed/categories-data'

export function useCategoryDraft(
  custom: () => readonly Category[],
  category?: Category,
  tagsOnly = false
) {
  const name = ref(category?.name ?? '')
  const text = ref(category?.tags.join(', ') ?? '')
  const tags = computed(() => [
    ...new Set(text.value.split(TAG_SEPARATORS).map(normalizeTag).filter(Boolean)),
  ])
  const duplicate = computed(() =>
    custom().some(
      (c) => c.id !== category?.id && c.name?.toLowerCase() === name.value.trim().toLowerCase()
    )
  )
  const valid = computed(
    () => tags.value.length > 0 && (tagsOnly || (!!name.value.trim() && !duplicate.value))
  )
  return { name, text, tags, duplicate, valid }
}
