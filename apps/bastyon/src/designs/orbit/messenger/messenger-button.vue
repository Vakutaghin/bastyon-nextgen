<script setup lang="ts">
import { MessageCircle } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useViewport } from '@/composables/use-viewport'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { useMessengerStore } from '@/features/messenger/store'
import { SC_Launcher } from './styled'

const { t } = useI18n()
const { isMobileOrTablet } = useViewport()
const prefs = useAppPreferencesStore()
const store = useMessengerStore()
</script>

<template>
  <SC_Launcher
    v-if="!isMobileOrTablet && prefs.chatButton"
    type="button"
    data-testid="chat-launcher"
    :aria-label="
      store.totalUnreadCount
        ? t('a11y.withUnread', { name: t('messenger.messages'), n: store.totalUnreadCount })
        : t('messenger.messages')
    "
    @click="store.openMessenger()"
  >
    <MessageCircle :size="25" />
    <span v-if="store.totalUnreadCount">{{
      store.totalUnreadCount > 99 ? '99+' : store.totalUnreadCount
    }}</span>
  </SC_Launcher>
</template>
