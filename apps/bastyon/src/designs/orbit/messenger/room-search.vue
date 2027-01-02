<script setup lang="ts">
import UiSelect from '@/ui/select'
import { computed, ref, watch, nextTick, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { CalendarDays, ChevronUp, ChevronDown, X } from '@lucide/vue'
import { useMessengerStore } from '@/features/messenger/store'
import { useGroupMembers } from '@/features/messenger/room/use-group-members'
import type { useRoomNavigation } from '@/features/messenger/room/use-room-navigation'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Tools } from './tools.styled'
const props = defineProps<{ navigation: ReturnType<typeof useRoomNavigation> }>()
const {
  roomSearch,
  searchQuery,
  searchActive,
  searchHits,
  searchIndex,
  searchOlder,
  searchNewer,
  searchSender,
  searchCounter,
  statusLine,
  dateMin,
  dateMax,
  jumpToDate,
} = props.navigation
const { t } = useI18n()
const store = useMessengerStore()
const open = defineModel<boolean>('open', { required: true })
const input = useTemplateRef<HTMLInputElement>('query')
const date = ref('')
const group = computed(() => (open.value && store.activeDialog?.group ? store.activeChatId : null))
const { members } = useGroupMembers(group)
watch(open, (v) => {
  if (v) void nextTick(() => input.value?.focus())
  else date.value = ''
})
function pick() {
  const day = new Date(date.value + 'T00:00:00')
  if (
    !Number.isFinite(day.getTime()) ||
    date.value > dateMax.value ||
    (dateMin.value && date.value < dateMin.value)
  )
    return
  jumpToDate(day.getTime())
}
</script>
<template>
  <SC_Tools v-if="open" role="search">
    <input
      class="grow"
      ref="query"
      v-model="searchQuery"
      data-testid="chat-search"
      :placeholder="t('messenger.searchPlaceholder')"
      :aria-label="t('messenger.searchPlaceholder')"
      @keydown.enter.prevent="$event.shiftKey ? searchNewer() : searchOlder()"
    />
    <label class="calendar"
      ><CalendarDays :size="18" /><input
        type="date"
        data-testid="chat-date-jump"
        :aria-label="t('messenger.jump.date')"
        v-model="date"
        :min="dateMin"
        :max="dateMax"
        @change="pick"
    /></label>
    <OrbitButton variant="ghost" :icon-label="t('messenger.listSearch.close')" @click="open = false"
      ><X :size="18"
    /></OrbitButton>
    <UiSelect
      v-if="group"
      class="wide"
      :aria-label="t('messenger.search.sender')"
      :value="searchSender || ''"
      @change="roomSearch.setSender(String($event) || null)"
      :options="[
        { value: '', label: t('messenger.search.allSenders') },
        ...members
          .filter((m) => m.membership === 'join')
          .map((m) => ({ value: m.id, label: m.name })),
      ]"
    />
    <div v-if="searchActive" class="wide">
      <span class="grow" role="status" data-testid="chat-search-count">{{ searchCounter }}</span>
      <OrbitButton
        variant="ghost"
        data-testid="chat-search-older"
        :icon-label="t('messenger.search.older')"
        :disabled="searchIndex >= searchHits.length - 1"
        @click="searchOlder"
        ><ChevronUp :size="18"
      /></OrbitButton>
      <OrbitButton
        variant="ghost"
        data-testid="chat-search-newer"
        :icon-label="t('messenger.search.newer')"
        :disabled="searchIndex <= 0"
        @click="searchNewer"
        ><ChevronDown :size="18"
      /></OrbitButton>
    </div>
  </SC_Tools>
  <SC_Tools v-if="statusLine" role="status"
    ><span class="grow">{{ statusLine.text }}</span>
    <OrbitButton v-if="statusLine.action" variant="soft" @click="statusLine.action.run">{{
      statusLine.action.label
    }}</OrbitButton></SC_Tools
  >
</template>
