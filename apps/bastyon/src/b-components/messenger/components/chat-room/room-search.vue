<template>
  <SC_SearchRow
    v-if="hasMessages"
    v-show="searchOpen"
    role="search"
    @keydown.esc.stop.prevent="closeSearch"
  >
    <SC_SearchField>
      <SC_SearchIcon><SearchOutlined /></SC_SearchIcon>
      <!-- Ищем сообщения одного участника группы: «От: Боб ×». -->
      <SC_SenderChip v-if="searchSender && !pickingSender" data-testid="chat-search-sender-chip">
        <span>{{ t('messenger.search.fromName', { name: senderName }) }}</span>
        <button
          type="button"
          data-testid="chat-search-sender-clear"
          :aria-label="t('messenger.search.allSenders')"
          :title="t('messenger.search.allSenders')"
          @click="clearSender"
        >
          <CloseOutlined />
        </button>
      </SC_SenderChip>
      <!-- Пока выбирают участника, поле ищет его по имени. -->
      <SC_SearchInput
        ref="searchInputRef"
        :value="pickingSender ? senderQuery : searchQuery"
        :placeholder="searchPlaceholder"
        :aria-label="searchPlaceholder"
        :role="pickingSender ? 'combobox' : undefined"
        :aria-expanded="pickingSender ? true : undefined"
        :aria-controls="pickingSender ? SENDER_LIST_ID : undefined"
        :aria-activedescendant="pickingSender ? senderActiveId : undefined"
        type="search"
        enterkeyhint="search"
        data-testid="chat-search"
        @input="onSearchInput"
        @keydown="onSearchKeydown"
        @blur="onSearchBlur"
      />
    </SC_SearchField>
    <SC_SearchTools>
      <!-- Найденное перебирается, лента остаётся на месте: «3 из 17», вверх — старше. -->
      <template v-if="searchActive">
        <SC_SearchCount data-testid="chat-search-count" aria-live="polite">{{
          searchCounter
        }}</SC_SearchCount>
        <SC_SearchNav
          type="button"
          data-testid="chat-search-older"
          :disabled="searchIndex >= searchHits.length - 1"
          :aria-label="t('messenger.search.older')"
          :title="t('messenger.search.older')"
          @click="searchOlder"
        >
          <CaretUpOutlined />
        </SC_SearchNav>
        <SC_SearchNav
          type="button"
          data-testid="chat-search-newer"
          :disabled="searchIndex <= 0"
          :aria-label="t('messenger.search.newer')"
          :title="t('messenger.search.newer')"
          @click="searchNewer"
        >
          <CaretDownOutlined />
        </SC_SearchNav>
      </template>
      <SC_SearchNav
        v-if="isGroupChat"
        type="button"
        data-testid="chat-search-sender"
        :class="{ on: pickingSender || !!searchSender }"
        :aria-pressed="pickingSender"
        :aria-label="t('messenger.search.sender')"
        :title="t('messenger.search.sender')"
        @mousedown.prevent
        @click="toggleSenderPicker"
      >
        <UserOutlined />
      </SC_SearchNav>
      <DateJumpButton :min="dateMin" :max="dateMax" @pick="jumpToDate" />
      <SC_SearchNav
        type="button"
        :title="t('messenger.listSearch.close')"
        :aria-label="t('messenger.listSearch.close')"
        @click="closeSearch"
      >
        <CloseOutlined />
      </SC_SearchNav>
    </SC_SearchTools>
  </SC_SearchRow>

  <SenderPicker
    v-if="pickingSender"
    ref="senderPickerRef"
    :list-id="SENDER_LIST_ID"
    :room-id="activeRoomId"
    :query="senderQuery"
    @pick="onPickSender"
  />

  <!-- Как идёт переход (по цитате, к дате) и поиск глубже загруженного. -->
  <SC_SearchStatus v-if="statusLine" role="status" data-testid="chat-search-status">
    <span>{{ statusLine.text }}</span>
    <SC_SearchStatusAction
      v-if="statusLine.action"
      type="button"
      data-testid="chat-search-action"
      @click="statusLine.action.run"
    >
      {{ statusLine.action.label }}
    </SC_SearchStatusAction>
  </SC_SearchStatus>
</template>
<script setup lang="ts">
import type { useRoomNavigation } from '@/features/messenger/room/use-room-navigation'
import { useI18n } from 'vue-i18n'
import {
  CaretDownOutlined,
  CaretUpOutlined,
  CloseOutlined,
  SearchOutlined,
  UserOutlined,
} from '@/components/icons'
import DateJumpButton from './date-jump-button.vue'
import SenderPicker from './sender-picker.vue'
import { useCloseOnBack } from '@/composables/use-back-button'
import {
  SC_SearchRow,
  SC_SearchField,
  SC_SearchIcon,
  SC_SenderChip,
  SC_SearchInput,
  SC_SearchTools,
  SC_SearchCount,
  SC_SearchNav,
  SC_SearchStatus,
  SC_SearchStatusAction,
} from './styled'

import { computed, ref, useId, nextTick, watch } from 'vue'
const { t } = useI18n()
const props = defineProps<{
  navigation: ReturnType<typeof useRoomNavigation>
  hasMessages: boolean
  activeRoomId: string | null
  isGroupChat: boolean
}>()
const searchOpen = defineModel<boolean>('open', { required: true })
const {
  roomSearch,
  searchQuery,
  searchActive,
  searchHits,
  searchIndex,
  searchOlder,
  searchNewer,
  clearSearch,
  searchSender,
  jumpToDate,
  dateMin,
  dateMax,
  searchCounter,
  statusLine,
} = props.navigation
watch(searchOpen, (on) => {
  if (on) focusSearch()
  else stopPickingSender()
})
// --- Сообщения одного участника группы (sender-picker) ---
const SENDER_LIST_ID = `chat-senders-${useId()}`
/** Выбирают участника: поле поиска ищет его по имени, под строкой — список. */
const pickingSender = ref(false)
const senderQuery = ref('')
const senderPickerRef = ref<InstanceType<typeof SenderPicker> | null>(null)
const searchInputRef = ref<{ $el?: HTMLInputElement } | null>(null)
const senderActiveId = computed<string | undefined>(() => senderPickerRef.value?.activeId)
/** Имя выбранного — как в списке участников, когда его выбрали. */
const senderName = ref('')
const searchPlaceholder = computed<string>(() =>
  pickingSender.value ? t('messenger.search.senderPlaceholder') : t('messenger.searchPlaceholder')
)

function closeSearch(): void {
  searchOpen.value = false
  stopPickingSender()
  clearSearch()
}
useCloseOnBack(searchOpen, closeSearch)

function focusSearch(): void {
  void nextTick(() => searchInputRef.value?.$el?.focus())
}
function stopPickingSender(): void {
  pickingSender.value = false
  senderQuery.value = ''
}
function toggleSenderPicker(): void {
  if (pickingSender.value) stopPickingSender()
  else pickingSender.value = true
  focusSearch()
}
function onPickSender(id: string, name: string): void {
  stopPickingSender()
  senderName.value = name
  roomSearch.setSender(id)
  focusSearch()
}
function clearSender(): void {
  roomSearch.setSender(null)
  focusSearch()
}
function onSearchInput(e: Event): void {
  const value = (e.target as HTMLInputElement).value
  if (pickingSender.value) senderQuery.value = value
  else searchQuery.value = value
}
/** Ушли из поля — список участников закрывается (его варианты фокус не берут). */
function onSearchBlur(): void {
  if (pickingSender.value) stopPickingSender()
}

/**
 * Enter — старше, Shift+Enter — новее, Esc — сбросить поиск (а не закрыть
 * чат), Backspace в пустом поле — убрать участника. Пока выбирают участника:
 * стрелки — по списку, Enter — выбрать, Esc — закрыть список.
 */
function onSearchKeydown(e: KeyboardEvent): void {
  if (pickingSender.value) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      senderPickerRef.value?.move(e.key === 'ArrowDown' ? 1 : -1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      senderPickerRef.value?.pickActive()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      stopPickingSender()
    }
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    if (e.shiftKey) searchNewer()
    else searchOlder()
  } else if (e.key === 'Escape' && (searchQuery.value || searchSender.value)) {
    e.preventDefault()
    e.stopPropagation()
    clearSearch()
  } else if (e.key === 'Backspace' && !searchQuery.value && searchSender.value) {
    e.preventDefault()
    roomSearch.setSender(null)
  }
}
</script>
