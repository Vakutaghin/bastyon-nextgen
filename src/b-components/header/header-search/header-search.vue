<template>
  <SC_HeaderSearchWrapper
    ref="wrapperRef"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
    @keydown.esc="close"
    @keyup="onKeyUp"
    @paste="onPaste"
  >
    <InputSearch
      v-model:value="searchQuery"
      :placeholder="t('search.placeholder')"
      :maxlength="SEARCH_MAX_LENGTH"
      allow-clear
      autocomplete="off"
      autocorrect="off"
      autocapitalize="off"
      spellcheck="false"
      @search="onEnter"
      @clear="onClear"
    />

    <HeaderSearchDropdown v-if="isOpen" :query="debouncedQuery" @close="close" />
  </SC_HeaderSearchWrapper>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { useSearchStore } from '@/stores/search-store'
import { MIN_QUERY_LENGTH } from '@/composables/use-search-query'
import { useSearchInput, SEARCH_MAX_LENGTH } from '@/features/search/use-search-input'
import InputSearch from '@/components/input-search/input-search.vue'
import HeaderSearchDropdown from './header-search-dropdown.vue'
import { useI18n } from 'vue-i18n'
import { SC_HeaderSearchWrapper } from './styled'

/**
 * `autofocus` — у поля на странице поиска телефона: открыли «Поиск» без
 * запроса — сразу клавиатура, как в мобильных приложениях.
 */
const props = defineProps<{ autofocus?: boolean }>()
const wrapperRef = ref<{ $el?: HTMLElement } | HTMLElement | null>(null)

const { t } = useI18n()

const searchStore = useSearchStore()
const { searchQuery, debouncedQuery, onKeyUp, onPaste, onEnter, cancel } = useSearchInput(close)
const isFocused = ref(false)
const dismissed = ref(false)
let blurTimer: ReturnType<typeof setTimeout> | null = null
watch(searchQuery, (value) => {
  if (value.trim()) dismissed.value = false
})
// Dropdown открыт когда инпут в фокусе И (есть достаточно длинный запрос,
// чтобы запустить поисковые RPC, ИЛИ есть история — тогда показываем Recent).
const isOpen = computed(() => {
  if (!isFocused.value || dismissed.value) return false
  if (debouncedQuery.value.length >= MIN_QUERY_LENGTH) return true
  return searchQuery.value.trim().length < MIN_QUERY_LENGTH && searchStore.recentHistory.length > 0
})

onMounted(() => {
  if (props.autofocus) {
    const wrapper = wrapperRef.value
    const el = wrapper instanceof HTMLElement ? wrapper : wrapper?.$el
    el?.querySelector('input')?.focus()
  }
})

function onFocusIn(): void {
  if (blurTimer) {
    clearTimeout(blurTimer)
    blurTimer = null
  }
  isFocused.value = true
}

function onFocusOut(event: Event): void {
  const next = (event as unknown as { relatedTarget: Node | null }).relatedTarget
  const wrapper = event.currentTarget as HTMLElement
  if (next && wrapper.contains(next)) return
  // Slight delay so click on items inside dropdown can complete first.
  blurTimer = setTimeout(() => {
    isFocused.value = false
    dismissed.value = false
    blurTimer = null
  }, 150)
}

function close(): void {
  cancel()
  isFocused.value = false
}

/** Поле стёрли крестиком — выпадашка не открывается. */
function onClear(): void {
  dismissed.value = true
}

onUnmounted(() => {
  if (blurTimer) clearTimeout(blurTimer)
})
</script>
