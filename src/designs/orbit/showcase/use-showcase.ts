import { computed, ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47, LOCALE_NAMES, loadLocaleMessages, SUPPORTED_LOCALES } from '@/i18n'
import { categoriesForLanguage, type Category } from '@/features/feed/categories-data'

export function useShowcase() {
  const { t, locale } = useI18n()
  const dark = ref(window.matchMedia('(prefers-color-scheme: dark)').matches)
  watchEffect(() => {
    document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
  })

  const languages = computed(() =>
    SUPPORTED_LOCALES.map((id) => ({
      id,
      label: LOCALE_NAMES[id],
      checked: id === locale.value,
    }))
  )
  // Не записываем язык и фильтры витрины в настройки клиента на том же origin.
  let request = 0
  const failed = ref(false)
  async function switchLanguage(key: string) {
    const language = SUPPORTED_LOCALES.find((id) => id === key)
    if (!language) return
    const current = ++request
    failed.value = false
    try {
      await loadLocaleMessages(language)
      if (request !== current) return
      locale.value = language
      document.documentElement.lang = bcp47(language)
    } catch {
      if (request === current) failed.value = true
    }
  }

  const adding = ref(false)
  const selected = ref(new Set<string>())
  const custom = ref<Category[]>([])
  const query = ref('')
  const categories = computed(() => {
    const needle = query.value.toLowerCase().trim().replace(/^#/, '')
    return [...custom.value, ...categoriesForLanguage(locale.value)]
      .map((c) => ({
        id: c.id,
        label: c.name ?? t(c.labelKey!),
        tags: c.tags.map((tag) => '#' + tag).join(' '),
      }))
      .filter(
        (c) => !needle || [c.label, c.tags].some((value) => value.toLowerCase().includes(needle))
      )
  })

  function toggle(id: string, checked: boolean) {
    if (checked) selected.value.add(id)
    else selected.value.delete(id)
  }

  function add(name: string, tags: string[]) {
    const id = 'preview-' + custom.value.length
    custom.value.unshift({ name, tags, id, icon: 'folder' })
    toggle(id, true)
    query.value = ''
    adding.value = false
  }

  return {
    dark,
    languages,
    switchLanguage,
    failed,
    query,
    adding,
    categories,
    selected,
    custom,
    toggle,
    add,
  }
}
