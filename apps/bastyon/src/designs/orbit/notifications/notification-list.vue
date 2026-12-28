<script setup lang="ts">
import { watch } from 'vue'
import { useElementRef } from '@/services/layers/trigger'
import { useI18n } from 'vue-i18n'
import { Settings, Hourglass, BellOff, RefreshCw, Trash2 } from '@lucide/vue'
import {
  CATEGORY_LABELS,
  HIDE_LABELS,
  useNotificationList,
} from '@/features/notifications/use-notification-list'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Chips } from '../feed/styled'
import { SC_Clear, SC_Events, SC_Filters, SC_Links } from './styled'
import { provideNotices } from './use-notices'
import { useCenter } from './use-center'
import NotificationItem from './notification-item.vue'

const { t } = useI18n()
const { visible, pending, onOpenChange } = useCenter()
const { store, question, settle } = provideNotices()
const {
  filter,
  source,
  list,
  shownCategories,
  unreadByCategory,
  isLoading,
  isEnriching,
  setFilter,
  showMore,
  onClearAll,
} = useNotificationList(() => visible.value)
const { el: filters, setRef: setFilters } = useElementRef()
watch(filter, () => {
  const scroll = filters.value?.parentElement
  if (scroll) scroll.scrollTop = 0
})
function showPending() {
  onOpenChange(false)
  pending.panel.value = 'pending'
}
</script>
<template>
  <OrbitDialog
    :open="visible"
    placement="reader"
    :title="t('header.notifications')"
    @update:open="onOpenChange"
  >
    <template #context>
      <SC_Clear
        v-if="source.length"
        type="button"
        :aria-label="t(HIDE_LABELS[filter])"
        :title="t(HIDE_LABELS[filter])"
        @click="onClearAll"
      >
        <Trash2 :size="20" aria-hidden="true" />
        <span>{{ t(HIDE_LABELS[filter]) }}</span>
      </SC_Clear>
    </template>
    <SC_Filters v-if="store.list.length" :ref="setFilters">
      <SC_Chips role="group" :aria-label="t('header.filterLabel')">
        <button type="button" :aria-pressed="filter === 'all'" @click="setFilter('all')">
          {{ t('header.filterAll') }}<b v-if="store.unreadCount">{{ store.unreadCount }}</b>
        </button>
        <button
          v-for="category in shownCategories"
          :key="category"
          type="button"
          :data-filter="category"
          :aria-pressed="filter === category"
          @click="setFilter(category)"
        >
          {{ t(CATEGORY_LABELS[category])
          }}<b v-if="unreadByCategory[category]">{{ unreadByCategory[category] }}</b>
        </button>
      </SC_Chips>
    </SC_Filters>
    <SC_Links v-if="store.failed" role="alert"
      >{{ t('chat.loadFailed')
      }}<OrbitButton variant="soft" @click="store.init()"
        ><RefreshCw :size="15" />{{ t('postCard.retry') }}</OrbitButton
      ></SC_Links
    >
    <SC_Events v-if="list.length" :aria-busy="isEnriching">
      <NotificationItem v-for="item in list" :key="item.id" :item="item" />
    </SC_Events>
    <div v-else-if="isLoading" role="status">{{ t('header.loading') }}<OrbitSkeleton /></div>
    <SC_Links v-else-if="!store.failed" role="status"
      ><BellOff :size="21" />{{
        t(
          !store.list.length || filter === 'all'
            ? 'header.noNewNotifications'
            : filter === 'comments'
              ? 'header.noComments'
              : 'header.noInFilter'
        )
      }}</SC_Links
    >
    <SC_Links v-if="source.length > list.length">
      <OrbitButton variant="soft" @click="showMore">{{ t('header.showMore') }}</OrbitButton>
    </SC_Links>
    <template #actions>
      <SC_Links>
        <RouterLink
          @click="onOpenChange(false)"
          to="/settings?tab=notifications"
          :aria-label="t('routes.settings')"
          :title="t('routes.settings')"
          ><Settings :size="18" /><span>{{ t('routes.settings') }}</span></RouterLink
        >
        <OrbitButton variant="ghost" @click="showPending"
          ><Hourglass :size="17" />{{ t('header.pendingTitle') }}</OrbitButton
        >
      </SC_Links>
    </template>
  </OrbitDialog>
  <OrbitDialog v-if="question" :open="true" :title="question.title" @update:open="settle()">
    {{ question.content }}
    <template #actions>
      <OrbitButton variant="ghost" @click="settle()">{{ question.cancelText }}</OrbitButton>
      <OrbitButton variant="danger" @click="settle(true)">{{ question.okText }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
