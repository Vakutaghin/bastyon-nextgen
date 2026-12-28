<template>
  <template v-for="menu in menus" :key="menu.id">
    <Dropdown
      v-if="isAuthenticated && menu.count.value > 0"
      :open="panel === menu.id"
      @update:open="togglePanel(menu.id, $event)"
      :trigger="['click']"
      placement="bottomRight"
    >
      <SC_EventsWrapper
        v-key-activate="{ popup: true }"
        role="button"
        tabindex="0"
        :data-events="menu.id"
        :title="t(menu.label)"
        :aria-label="t(menu.label) + ' (' + menu.count.value + ')'"
        aria-haspopup="true"
        :aria-expanded="panel === menu.id ? 'true' : 'false'"
      >
        <Badge :count="menu.count.value">
          <component :is="menu.icon" />
        </Badge>
      </SC_EventsWrapper>

      <template #overlay>
        <SC_PendingEventsMenu @click.stop @mousedown.stop>
          <SC_MenuHeader>
            <component :is="menu.icon" />
            <SC_MenuTitle>{{ t(menu.label) }}</SC_MenuTitle>
            <HelpLink topic="transactions" />
          </SC_MenuHeader>

          <SC_EmptyMessage v-if="menu.items.value.length === 0">
            {{ t('header.noActiveEvents') }}
          </SC_EmptyMessage>

          <SC_EventsList v-else role="list">
            <SC_EventItem
              v-for="item in menu.items.value"
              :key="item.key"
              role="listitem"
              @click.stop
              @mousedown.stop
            >
              <SC_EventTop>
                <SC_KindChip>
                  <StarFilled v-if="item.kind === 'rating'" />
                  <FileTextOutlined v-else-if="item.kind === 'post'" />
                  <component :is="TX_ICONS[item.txKind]" v-else-if="item.kind === 'tx'" />
                  <MessageOutlined v-else />
                  <span>{{ kindLabel(item) }}</span>
                </SC_KindChip>
                <SC_PendingTag>
                  <ClockCircleOutlined />
                  {{ statusLabel(item) }}
                </SC_PendingTag>
              </SC_EventTop>

              <!-- Оценка поста -->
              <SC_EventPanel v-if="item.kind === 'rating'">
                <SC_EventContent>
                  <SC_PostTitle :title="item.postTitle || t('header.untitled')">
                    {{ item.postTitle || t('header.untitled') }}
                  </SC_PostTitle>
                  <SC_RatingDisplay>
                    <StarFilled />
                    <SC_RatingValue>{{ item.ratingValue }}</SC_RatingValue>
                  </SC_RatingDisplay>
                </SC_EventContent>
              </SC_EventPanel>

              <!-- Пост -->
              <template v-else-if="item.kind === 'post'">
                <SC_EventPanel>
                  <template v-if="item.title">
                    <SC_PostTitle :title="item.title">{{ item.title }}</SC_PostTitle>
                    <SC_SnippetSpaced :title="item.message">
                      {{ cleanText(item.message) }}
                    </SC_SnippetSpaced>
                  </template>
                  <SC_Snippet v-else :title="item.message">{{
                    cleanText(item.message)
                  }}</SC_Snippet>
                </SC_EventPanel>
                <SC_ItemActions>
                  <Button type="link" size="small" @click="openPreview(item.id)">
                    {{ t('header.goToPost') }}
                  </Button>
                </SC_ItemActions>
              </template>

              <!-- Любая другая транзакция: продвижение, перевод, правка, подписка… -->
              <template v-else-if="item.kind === 'tx'">
                <SC_EventPanel v-if="item.title || item.amount">
                  <SC_PostTitle v-if="item.title" :title="item.title">{{
                    item.title
                  }}</SC_PostTitle>
                  <SC_SnippetSpaced v-if="item.amount">
                    {{ formatPaymentAmount(item.amount) }} PKOIN
                  </SC_SnippetSpaced>
                </SC_EventPanel>
                <SC_ItemActions>
                  <Button
                    v-if="item.postId && item.txKind !== 'postDelete'"
                    type="link"
                    size="small"
                    @click="go(`/post/${item.postId}`)"
                  >
                    {{ t('header.goToPost') }}
                  </Button>
                  <Button
                    v-else-if="item.address"
                    type="link"
                    size="small"
                    @click="go(`/${item.address}`)"
                  >
                    {{ t('header.openProfile') }}
                  </Button>
                  <Button type="link" size="small" @click="go(`/explorer/tx/${item.txid}`)">
                    {{ t('header.openTx') }}
                  </Button>
                </SC_ItemActions>
              </template>

              <!-- Комментарий -->
              <SC_EventPanel v-else>
                <SC_PostTitle :title="item.postTitle || t('header.untitled')">
                  {{ item.postTitle || t('header.untitled') }}
                </SC_PostTitle>
                <SC_SnippetSpaced :title="item.message">
                  {{ cleanText(item.message) }}
                </SC_SnippetSpaced>
              </SC_EventPanel>
            </SC_EventItem>
          </SC_EventsList>
        </SC_PendingEventsMenu>
      </template>
    </Dropdown>
  </template>

  <PendingPostPreviewModal
    v-model:open="previewOpen"
    :post="previewPost"
    :author="myAuthor"
    :confirmed="previewConfirmed"
    :scheduled="previewScheduled"
  />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Dropdown from '@/components/dropdown'
import Badge from '@/components/badge'
import Button from '@/components/button'
import {
  HourglassOutlined,
  CalendarOutlined,
  StarFilled,
  ClockCircleOutlined,
  FileTextOutlined,
  MessageOutlined,
  ThunderboltOutlined,
  PushpinOutlined,
  SendOutlined,
  GiftOutlined,
  CrownOutlined,
  WalletOutlined,
  EditOutlined,
  DeleteOutlined,
  RiseOutlined,
  UserOutlined,
  UserAddOutlined,
  UserDeleteOutlined,
  StopOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  FlagOutlined,
  CollectionIcon,
} from '@/components/icons'
import type { PendingKind } from '@/blockchain/core/transactions/broadcast-events'
import { usePendingEvents } from '@/features/notifications/use-pending-events'
import { formatPaymentAmount } from '@/helpers/common/pkoin-formatter'
import PendingPostPreviewModal from './pending-post-preview-modal.vue'
import {
  SC_EventsWrapper,
  SC_PendingEventsMenu,
  SC_MenuHeader,
  SC_MenuTitle,
  SC_EmptyMessage,
  SC_EventsList,
  SC_EventItem,
  SC_EventTop,
  SC_KindChip,
  SC_PendingTag,
  SC_EventPanel,
  SC_EventContent,
  SC_PostTitle,
  SC_RatingDisplay,
  SC_RatingValue,
  SC_Snippet,
  SC_SnippetSpaced,
  SC_ItemActions,
} from './styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { vKeyActivate } from '@/helpers/a11y/key-activate'

/** Значок вида транзакции. */
const TX_ICONS: Record<PendingKind, unknown> = {
  // Новые посты и комментарии в часах показывают свои сторы — значки на всякий случай.
  post: FileTextOutlined,
  comment: MessageOutlined,
  boost: ThunderboltOutlined,
  transfer: SendOutlined,
  donate: GiftOutlined,
  paidSubscription: CrownOutlined,
  paidSubscriptionPrice: CrownOutlined,
  payment: WalletOutlined,
  postEdit: EditOutlined,
  postDelete: DeleteOutlined,
  postPin: PushpinOutlined,
  commentEdit: EditOutlined,
  commentDelete: DeleteOutlined,
  commentScore: RiseOutlined,
  pollVote: CheckOutlined,
  profile: UserOutlined,
  registration: UserOutlined,
  subscribe: UserAddOutlined,
  unsubscribe: UserDeleteOutlined,
  block: StopOutlined,
  unblock: CheckCircleOutlined,
  complaint: FlagOutlined,
  collection: CollectionIcon,
  collectionEdit: EditOutlined,
  collectionDelete: DeleteOutlined,
  other: ClockCircleOutlined,
}

const { t } = useI18n()

const {
  panel,
  togglePanel,
  scheduledItems,
  scheduledCount,
  previewScheduled,
  isAuthenticated,
  pendingCount,
  pendingItems,
  previewOpen,
  previewPost,
  previewConfirmed,
  myAuthor,
  openPreview,
  go,
  kindLabel,
  statusLabel,
  cleanText,
} = usePendingEvents()

const menus = [
  {
    id: 'scheduled',
    label: 'header.scheduledTitle',
    icon: CalendarOutlined,
    count: scheduledCount,
    items: scheduledItems,
  },
  {
    id: 'pending',
    label: 'header.pendingTitle',
    icon: HourglassOutlined,
    count: pendingCount,
    items: pendingItems,
  },
] as const
</script>
