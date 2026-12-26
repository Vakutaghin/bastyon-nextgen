import { useTemplateRef, computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRpcQuery } from '@/composables/use-rpc-query'
import { rpcEndpoints } from '@nextgen/pocketnet/network'
import { useAuthStore } from '@/blockchain'
import { readRecentPostTags } from './recent-post-tags'
import { useFiltersStore } from '@/stores/filters-store'
import { categoriesForLanguage } from '@/features/feed/categories-data'
import { normalizeTag, TAG_SEPARATORS } from '@/features/posts/post-tags'
import {
  filterTagSuggestions,
  NO_ACTIVE_SUGGESTION,
  resolveTagOnEnter,
} from '@/features/posts/composer/tag-suggestions'

export interface TagFieldProps {
  tags: string[]
  full: boolean
  /** Сколько тегов можно: счётчик «2/5» в строке. */
  max: number
  inputValue: string
  /** Идёт публикация поста: теги уже в нём. */
  disabled?: boolean
  /** Язык поста: подсказки — из тегов этого языка. */
  language: string
}
export interface TagFieldEvents {
  (e: 'add', raw: string): void
  (e: 'remove', tag: string): void
  (e: 'backspace'): void
  (e: 'update:inputValue', value: string): void
}
export function useTagField(props: TagFieldProps, emit: TagFieldEvents) {
  const { t } = useI18n()
  const auth = useAuthStore()
  const filters = useFiltersStore()
  // В пост уходят только теги. Группа добавляется целиком, с учётом ещё набираемого тега.
  const choices = computed(() => {
    const present = new Set(props.tags.map((tag) => tag.toLowerCase()))
    const pending = normalizeTag(props.inputValue)
    return [...filters.customCategories, ...categoriesForLanguage(props.language)].map((c) => {
      const tags = [...new Set(c.tags.map(normalizeTag).filter(Boolean))]
      const extra = [...new Set([pending, ...tags])].filter((tag) => tag && !present.has(tag))
      return {
        id: c.id,
        label: c.labelKey ? t(c.labelKey) : c.name,
        tags,
        extra,
        available:
          tags.some((tag) => !present.has(tag)) && props.tags.length + extra.length <= props.max,
      }
    })
  })
  function chooseCategory(e: Event) {
    const el = e.target as HTMLSelectElement
    addCategory(el.value)
    el.value = ''
  }
  function addCategory(id: string) {
    const choice = choices.value.find((c) => c.id === id)
    if (!choice?.available || props.disabled) return
    for (const tag of choice.extra) emit('add', tag)
    emit('update:inputValue', '')
  }

  // ref на SC_TagInput (styled.input) — Vue кладёт сюда инстанс обёртки, а не DOM-узел,
  // поэтому держим оба варианта и достаём нативный input через $el (как getTextareaEl в post-composer).
  const inputRef = useTemplateRef<HTMLInputElement | { $el?: HTMLInputElement }>('inputRef')

  function getInputEl(): HTMLInputElement | null {
    const r = inputRef.value
    if (!r) return null
    if (typeof (r as HTMLInputElement).focus === 'function') return r as HTMLInputElement
    return (r as { $el?: HTMLInputElement }).$el ?? null
  }
  const open = ref(false)
  const activeIndex = ref(NO_ACTIVE_SUGGESTION)

  // Поле заблокировали, пока в нём был фокус: blur приходит не везде, а
  // подсказки не должны ни висеть, ни всплыть сами, когда блокировка снимется.
  watch(
    () => props.disabled,
    (disabled) => {
      if (disabled) open.value = false
    }
  )

  // Облако трендовых тегов (gettags не умеет префикс-поиск — фильтруем на клиенте).
  // Тот же ключ, что у облака тегов в сайдбаре: один запрос, один кэш.
  const { data: tagsResponse } = useRpcQuery(
    () => ['tags', 'cloud', props.language, '100'],
    () => ({
      method: rpcEndpoints.getTags,
      parameters: ['', '100', '', props.language],
      options: { auth: false },
    }),
    { staleTime: 5 * 60 * 1000, gcTime: 10 * 60 * 1000, refetchOnWindowFocus: false }
  )

  interface RawTag {
    tag?: string
    name?: string
  }

  const cloud = computed<string[]>(() => {
    const response = tagsResponse.value as unknown
    let raw: RawTag[] = []
    if (Array.isArray(response)) raw = response as RawTag[]
    else if (response && typeof response === 'object') {
      const r = response as Record<string, unknown>
      if (Array.isArray(r.data)) raw = r.data as RawTag[]
      else if (Array.isArray(r.result)) raw = r.result as RawTag[]
      else if (Array.isArray(r.tags)) raw = r.tags as RawTag[]
    }
    return raw.map((item) => item.tag || item.name || '').filter(Boolean)
  })

  // При каждом открытии поля подхватываем теги последней публикации.
  const recent = computed(() =>
    open.value && auth.isUserAuthenticated
      ? readRecentPostTags(auth.getUserAddress, props.language)
      : []
  )
  const suggestions = computed(() =>
    filterTagSuggestions([...recent.value, ...cloud.value], props.inputValue, props.tags)
  )

  const focusInput = (): void => {
    getInputEl()?.focus()
  }

  const onInput = (e: Event): void => {
    const input = e.target as HTMLInputElement
    // Клавиатура Android не сообщает, какую клавишу нажали (keydown без key),
    // и пробел с запятой оставались в поле: слова до них — уже теги.
    const parts = input.value.split(TAG_SEPARATORS)
    const rest = parts.pop() ?? ''
    for (const part of parts) if (part) emit('add', part)
    // Поле могло не перерисоваться: значение в модели то же («» до пробела и после).
    if (input.value !== rest) input.value = rest
    emit('update:inputValue', rest)
    open.value = true
    activeIndex.value = NO_ACTIVE_SUGGESTION
  }

  // Вставлен список тегов: все — сразу, и последний тоже. Переводы строк
  // однострочное поле само выбросило бы, и слова слиплись бы в одно.
  const onPaste = (e: Event): void => {
    const pasted = (e as ClipboardEvent).clipboardData?.getData('text/plain') ?? ''
    if (!TAG_SEPARATORS.test(pasted.trim().replace(/^#+/, ''))) return
    e.preventDefault()
    const input = e.target as HTMLInputElement
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? start
    const list = input.value.slice(0, start) + pasted + input.value.slice(end)
    for (const part of list.split(TAG_SEPARATORS)) if (part) emit('add', part)
    input.value = ''
    emit('update:inputValue', '')
  }

  // Список после выбора не закрывается: теги выбирают подряд. Раньше он
  // закрывался, а поле оставалось в фокусе, и следующий тег открывался, только
  // если убрать фокус и нажать на поле снова.
  const select = (tag: string): void => {
    emit('add', tag)
    activeIndex.value = NO_ACTIVE_SUGGESTION
  }

  const onBlur = (): void => {
    // Задержка, чтобы успел отработать выбор подсказки.
    setTimeout(() => {
      open.value = false
    }, 120)
  }

  const onKeydown = (e: KeyboardEvent): void => {
    const list = suggestions.value
    if (open.value && list.length > 0) {
      if (e.key === 'ArrowDown') {
        activeIndex.value = Math.min(activeIndex.value + 1, list.length - 1)
        e.preventDefault()
        return
      }
      if (e.key === 'ArrowUp') {
        // Выше первой подсказки — обратно к набранному слову.
        activeIndex.value = Math.max(activeIndex.value - 1, NO_ACTIVE_SUGGESTION)
        e.preventDefault()
        return
      }
      if (e.key === 'Escape') {
        e.stopPropagation()
        open.value = false
        return
      }
    }

    if (e.key === 'Enter') {
      e.preventDefault()
      const tag = resolveTagOnEnter(open.value ? list : [], activeIndex.value, props.inputValue)
      if (tag) select(tag)
      return
    }

    if (e.key === ',' || e.key === ' ') {
      if (props.inputValue.trim()) {
        e.preventDefault()
        emit('add', props.inputValue)
      }
      return
    }

    if (e.key === 'Backspace' && !props.inputValue) {
      emit('backspace')
    }
  }

  return {
    focusInput,
    onInput,
    onPaste,
    onKeydown,
    open,
    onBlur,
    choices,
    chooseCategory,
    suggestions,
    activeIndex,
    select,
    addCategory,
  }
}
