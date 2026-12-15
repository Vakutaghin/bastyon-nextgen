<template>
  <SC_RoomTools data-testid="chat-room-tools">
    <AudioCallControl v-if="direct" ref="phone" :room-id="roomId" />
    <SC_ToolButton
      v-if="canSearch"
      type="button"
      data-testid="chat-search-toggle"
      :aria-expanded="searchOpen"
      :aria-label="t('messenger.searchPlaceholder')"
      :title="t('messenger.searchPlaceholder')"
      @click="emit('toggle-search')"
    >
      <SearchOutlined />
    </SC_ToolButton>

    <ChatExport ref="archive" :room-id="roomId" :from-menu="direct" />
    <template v-if="direct">
      <Dropdown v-model:open="menuOpen" placement="bottomRight">
        <SC_ToolButton type="button" :aria-label="label" :title="label" data-testid="chat-actions">
          <EllipsisOutlined />
        </SC_ToolButton>
        <template #overlay>
          <SC_RoomMenu :items="items" :aria-label="label" @click="select($event.key)" />
        </template>
      </Dropdown>
      <ChatBlockControl ref="block" :room-id="roomId" :remove-dialog="store.deleteDialog" />
      <AudioCallHistory v-if="historyOpen" :room-id="roomId" @close="historyOpen = false" />
    </template>
  </SC_RoomTools>
</template>

<script setup lang="ts">
import { EllipsisOutlined, SearchOutlined } from '@/components/icons'
import Dropdown from '@/components/dropdown'
import { useMessengerStore } from '@/features/messenger/store'
import AudioCallControl from '../audio-call/audio-call-control.vue'
import AudioCallHistory from '../audio-call/audio-call-history.vue'
import ChatBlockControl from './chat-block-control.vue'
import ChatExport from './chat-export.vue'
import { SC_RoomTools, SC_RoomMenu, SC_ToolButton } from './tools.styled'
import { useChatRoomTools } from './use-chat-room-tools'

const props = defineProps<{
  roomId: string
  direct: boolean
  canSearch: boolean
  searchOpen: boolean
}>()
const emit = defineEmits<{ 'toggle-search': [] }>()
const store = useMessengerStore()
const { t, label, menuOpen, historyOpen, items, select } = useChatRoomTools(props)
</script>
