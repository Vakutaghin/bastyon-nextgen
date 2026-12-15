<template>
  <template v-if="isAuthenticated">
    <!-- На телефоне выпадашка не раскрывается: список открывается окном во
         весь экран (ниже). Выпадашка вылезала за край экрана, а прокрутка
         списка внутри неё цеплялась за страницу. -->
    <Dropdown
      :open="visible && !sheet"
      :trigger="['click']"
      placement="bottomRight"
      overlay-class="header-notifications-dropdown"
      @open-change="onOpenChange"
    >
      <SC_NotificationsWrapper
        v-key-activate="{ popup: true }"
        role="button"
        tabindex="0"
        :aria-label="unreadLabel(t('header.notifications'), unreadCount > 99 ? '99+' : unreadCount)"
        aria-haspopup="true"
        :aria-expanded="visible ? 'true' : 'false'"
      >
        <Badge :count="unreadCount">
          <BellOutlined />
        </Badge>
      </SC_NotificationsWrapper>

      <template #overlay>
        <NotificationsPanel v-if="!sheet" :visible="visible" @close="onOpenChange(false)" />
      </template>
    </Dropdown>

    <Modal
      v-if="sheet"
      :open="visible"
      :aria-label="t('header.notifications')"
      class="notifications-modal"
      :closable="false"
      :footer="null"
      @cancel="onOpenChange(false)"
    >
      <NotificationsPanel :visible="visible" sheet @close="onOpenChange(false)" />
    </Modal>
  </template>
</template>

<script setup lang="ts">
import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Dropdown from '@/components/dropdown'
import Badge from '@/components/badge'
import { BellOutlined } from '@/components/icons'
import Modal from '@/components/modal/modal.vue'
import { useNotificationPanel } from '@/features/notifications/use-notification-panel'
import { useViewport } from '@/composables/use-viewport'
import NotificationsPanel from './notifications-panel.vue'
import { SC_NotificationsWrapper } from './styled'
import { vKeyActivate } from '@/helpers/a11y/key-activate'
import { unreadLabel } from '@/helpers/a11y/unread-label'

const { t } = useI18n()

const { isMobileOrTablet: sheet } = useViewport()
const { isAuthenticated, visible, unreadCount, onOpenChange } = useNotificationPanel()

// Повернули телефон или сузили окно с открытым списком: другой вид — закрываем.
watch(sheet, () => {
  if (visible.value) onOpenChange(false)
})
</script>
