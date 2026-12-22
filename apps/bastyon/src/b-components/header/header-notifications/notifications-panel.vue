<template>
  <SC_NotificationsMenu :class="{ sheet }" @click.stop @mousedown.stop>
    <SC_NotificationsHeader>
      <SC_NotificationsTitle>{{ t('header.notifications') }}</SC_NotificationsTitle>
      <SC_NotificationsHeaderActions>
        <SC_ClearAllButton v-if="source.length > 0" type="button" @click.stop="onClearAll">
          {{ t(HIDE_LABELS[filter]) }}
        </SC_ClearAllButton>
        <SC_CloseButton
          v-if="sheet"
          type="button"
          :aria-label="t('common.close')"
          @click.stop="emit('close')"
        >
          <CloseOutlined />
        </SC_CloseButton>
      </SC_NotificationsHeaderActions>
    </SC_NotificationsHeader>

    <!-- Разделы: комментарии легко потерять среди оценок и подписок, переводы — среди
         всего остального. Показываем только разделы, где что-то есть. -->
    <SC_FilterRow
      v-if="notificationsStore.list.length > 0"
      role="group"
      :aria-label="t('header.filterLabel')"
    >
      <SC_FilterChip type="button" :aria-pressed="filter === 'all'" @click.stop="setFilter('all')">
        {{ t('header.filterAll') }}
      </SC_FilterChip>
      <SC_FilterChip
        v-for="category in shownCategories"
        :key="category"
        type="button"
        :data-filter="category"
        :aria-pressed="filter === category"
        @click.stop="setFilter(category)"
      >
        {{ t(CATEGORY_LABELS[category]) }}
        <SC_FilterCount v-if="unreadByCategory[category] > 0">
          {{ unreadByCategory[category] }}
        </SC_FilterCount>
      </SC_FilterChip>
    </SC_FilterRow>

    <SC_EnrichingHint v-if="isEnriching && list.length > 0" />

    <SC_LoaderWrap v-if="notificationsStore.failed" role="alert">
      {{ t('chat.loadFailed') }}
      <SC_ClearAllButton type="button" @click="notificationsStore.init()">{{
        t('postCard.retry')
      }}</SC_ClearAllButton>
    </SC_LoaderWrap>
    <SC_LoaderWrap v-if="isLoading && list.length === 0">
      {{ t('header.loading') }}
    </SC_LoaderWrap>
    <SC_EmptyMessage v-else-if="list.length === 0 && !notificationsStore.failed">
      {{
        filter === 'all' || notificationsStore.list.length === 0
          ? t('header.noNewNotifications')
          : filter === 'comments'
            ? t('header.noComments')
            : t('header.noInFilter')
      }}
    </SC_EmptyMessage>
    <SC_NotificationsList v-else>
      <SC_NotificationItem
        v-for="item in list"
        :key="item.id"
        :seen="isSeen(item)"
        :aria-busy="openingId === item.id || undefined"
        data-testid="notification-item"
      >
        <SC_NotificationItemBody @click="openItem(item)">
          <SC_NotificationHead>
            <SC_NotificationTypePill :variant="item.type">
              <component :is="iconComponentFor(item)" />
              <span>{{ getTypeLabel(item) }}</span>
            </SC_NotificationTypePill>
            <SC_NotificationItemTime>
              <!-- Пока догружается пост или комментарий — крутилка вместо времени. -->
              <LoadingOutlined v-if="openingId === item.id" spin />
              <template v-else>{{ formatTime(item) }}</template>
            </SC_NotificationItemTime>
          </SC_NotificationHead>

          <SC_NotificationActor>
            <!-- Аватар и имя — в профиль; всё остальное — туда, о чём уведомление. -->
            <SC_ActorAvatarButton
              type="button"
              tabindex="-1"
              aria-hidden="true"
              @click.stop="openActor(item)"
            >
              <UserMark :mark="userMarkOf(item.from ?? item.fromSnapshot?.address)" :size="14">
                <!-- Профиль ещё грузится: скелетоны вместо адреса и буквы. -->
                <Skeleton
                  v-if="notificationsStore.isActorPending(item)"
                  data-testid="actor-avatar-skeleton"
                  :width="28"
                  :height="28"
                  radius="50%"
                />
                <SC_NotificationAvatar
                  v-else-if="avatarOf(item)"
                  :class="{ loaded: loadedAvatars.has(avatarOf(item)!) }"
                >
                  <img
                    v-if="avatarSrcOf(item)"
                    :src="avatarSrcOf(item)"
                    :alt="getDisplayName(item)"
                    loading="lazy"
                    decoding="async"
                    crossorigin="anonymous"
                    @load="onAvatarLoad(item, $event)"
                    @error="brokenAvatars.add(avatarOf(item)!)"
                  />
                </SC_NotificationAvatar>
                <SC_NotificationAvatarLetter v-else>
                  {{ getInitial(item) }}
                </SC_NotificationAvatarLetter>
              </UserMark>
            </SC_ActorAvatarButton>

            <SC_NotificationActorText>
              <SC_NotificationActorName v-if="notificationsStore.isActorPending(item)">
                <Skeleton data-testid="actor-name-skeleton" :width="96" :height="12" />
              </SC_NotificationActorName>
              <SC_ActorNameButton
                v-else-if="actorAddress(item)"
                type="button"
                :aria-label="t('header.openActorProfile', { name: getDisplayName(item) })"
                @click.stop="openActor(item)"
              >
                {{ getDisplayName(item) }}
              </SC_ActorNameButton>
              <SC_NotificationActorName v-else>{{ getDisplayName(item) }}</SC_NotificationActorName>
              <SC_NotificationAction>{{ getActionLine(item) }}</SC_NotificationAction>
            </SC_NotificationActorText>
          </SC_NotificationActor>

          <SC_NotificationPreview v-if="hasPreview(item)" :variant="item.type">
            <SC_RatingValue
              v-if="item.type === 'rating' && item.upvoteVal != null"
              :positive="getRatingDisplay(item).positive"
            >
              {{ getRatingDisplay(item).label }}
            </SC_RatingValue>

            <!-- Сумма входящего перевода или награды: «+1.5 PKOIN». -->
            <SC_RatingValue v-if="item.description" :positive="true">
              {{ item.description }}
            </SC_RatingValue>

            <SC_CommentPreview v-if="getCommentText(item)" :expanded="isExpanded(item.id)">{{
              getCommentDisplay(item)
            }}</SC_CommentPreview>

            <SC_ExpandToggle
              v-if="isCommentLong(item)"
              type="button"
              @click.stop="toggleExpand(item.id)"
            >
              {{ isExpanded(item.id) ? t('header.collapse') : t('header.showFull') }}
            </SC_ExpandToggle>

            <SC_PostRef v-if="getPostCaption(item)">
              <SC_PostRefLabel>{{ t('header.postLabel') }}</SC_PostRefLabel>
              <SC_PostRefText>{{ getPostCaption(item) }}</SC_PostRefText>
            </SC_PostRef>
          </SC_NotificationPreview>

          <!-- Комментарий к посту или ответ вам: ответить сразу, у самого комментария,
               или оценить, не выходя из списка. -->
          <SC_ReplyRow v-if="isReplyableNotification(item)">
            <SC_ReplyButton
              type="button"
              :disabled="openingId !== null"
              @click.stop="openItem(item, true)"
            >
              <MessageOutlined />
              {{ t('header.reply') }}
            </SC_ReplyButton>
            <NotificationVotes
              :comment="votableComment(item)"
              :voting="voting"
              @like="vote(item, 1)"
              @dislike="vote(item, -1)"
            />
            <SC_AnsweredMark v-if="notificationsStore.answeredIds.has(item.id)">
              <CheckOutlined />
              {{ t('header.answered') }}
            </SC_AnsweredMark>
          </SC_ReplyRow>
        </SC_NotificationItemBody>

        <SC_NotificationItemActions @click.stop>
          <Dropdown trigger="click" placement="bottomRight">
            <SC_NotificationItemTrigger type="button" :aria-label="t('header.more')">
              <EllipsisOutlined />
            </SC_NotificationItemTrigger>
            <template #overlay>
              <Menu :items="itemMenu(item)" @click="onItemMenuClick" />
            </template>
          </Dropdown>
        </SC_NotificationItemActions>
      </SC_NotificationItem>

      <SC_ShowMoreButton v-if="source.length > list.length" type="button" @click.stop="showMore">
        {{ t('header.showMore') }}
      </SC_ShowMoreButton>
    </SC_NotificationsList>
  </SC_NotificationsMenu>
</template>

<script setup lang="ts">
import { type Component } from 'vue'
import {
  useNotificationList,
  CATEGORY_LABELS,
  HIDE_LABELS,
} from '@/features/notifications/use-notification-list'
import { useNotificationDetails } from '@/features/notifications/use-notification-details'
import { useI18n } from 'vue-i18n'
import Dropdown from '@/components/dropdown'
import Menu from '@/components/menu'
import {
  CloseOutlined,
  EllipsisOutlined,
  StarFilled,
  MessageOutlined,
  UserAddOutlined,
  RetweetOutlined,
  DollarOutlined,
  NotificationOutlined,
  EditOutlined,
  CheckOutlined,
  LoadingOutlined,
} from '@/components/icons'
import { useNotificationsStore } from '@/stores'
import { useChainInfoStore } from '@/stores/chain-info-store'
import { isTxid } from '@/b-components/chain-info/chain-link'
import type { NotificationItem } from '@/stores/notifications-store'
import { isReplyableNotification, notificationTarget } from '@/stores/notification-target'
import UserMark from '@/components/user-mark'
import Skeleton from '@/components/skeleton'
import { userMarkOf } from '@/services/user-marks'
import { ICON_BY_TYPE, notificationTypeLabelKey } from './helpers/notification-type-map'
import { useNotificationActions } from '@/features/notifications/use-notification-actions'
import NotificationVotes from './notification-votes.vue'
import {
  SC_NotificationsMenu,
  SC_NotificationsHeader,
  SC_NotificationsTitle,
  SC_NotificationsHeaderActions,
  SC_ClearAllButton,
  SC_CloseButton,
  SC_NotificationsList,
  SC_EmptyMessage,
  SC_LoaderWrap,
  SC_EnrichingHint,
  SC_FilterRow,
  SC_FilterChip,
  SC_FilterCount,
  SC_ShowMoreButton,
} from './styled'
import {
  SC_NotificationItem,
  SC_NotificationItemBody,
  SC_NotificationItemActions,
  SC_NotificationItemTrigger,
  SC_NotificationHead,
  SC_NotificationTypePill,
  SC_NotificationActor,
  SC_NotificationAvatar,
  SC_NotificationAvatarLetter,
  SC_NotificationActorText,
  SC_NotificationActorName,
  SC_ActorAvatarButton,
  SC_ActorNameButton,
  SC_NotificationAction,
  SC_NotificationItemTime,
  SC_NotificationPreview,
  SC_RatingValue,
  SC_CommentPreview,
  SC_ExpandToggle,
  SC_PostRef,
  SC_PostRefLabel,
  SC_PostRefText,
  SC_ReplyRow,
  SC_ReplyButton,
  SC_AnsweredMark,
} from './notification-item.styled'

// ICON_BY_TYPE возвращает строковые имена; в script setup нужны сами компоненты.
const ICON_COMPONENTS: Record<string, Component> = {
  StarFilled,
  MessageOutlined,
  UserAddOutlined,
  RetweetOutlined,
  DollarOutlined,
  NotificationOutlined,
  EditOutlined,
}

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    /** Список на экране: пока он открыт, догружаются имена и тексты. */
    visible: boolean
    /** Окно во весь экран телефона, а не выпадашка: своя кнопка закрытия. */
    sheet?: boolean
  }>(),
  { sheet: false }
)

const emit = defineEmits<{ close: [] }>()

const notificationsStore = useNotificationsStore()

const {
  filter,
  source,
  list,
  unreadByCategory,
  shownCategories,
  isLoading,
  isEnriching,
  setFilter,
  showMore,
  onClearAll,
} = useNotificationList(() => props.visible)
const {
  formatTime,
  isSeen,
  getDisplayName,
  getInitial,
  loadedAvatars,
  brokenAvatars,
  avatarOf,
  avatarSrcOf,
  onAvatarLoad,
  getActionLine,
  getCommentText,
  isCommentLong,
  getCommentDisplay,
  isExpanded,
  toggleExpand,
  getPostCaption,
  hasPreview,
  getRatingDisplay,
  actorAddress,
} = useNotificationDetails()
const { openingId, openItem, openActor, voting, votableComment, vote } = useNotificationActions(
  () => props.visible,
  () => emit('close')
)

function iconComponentFor(item: NotificationItem): Component {
  const name = ICON_BY_TYPE[item.type] ?? 'EditOutlined'
  return ICON_COMPONENTS[name] ?? EditOutlined
}

function getTypeLabel(item: NotificationItem): string {
  return t(notificationTypeLabelKey(item))
}

/**
 * Меню уведомления: «Открыть» — то же, что нажатие (с клавиатуры иначе не
 * открыть), «В блокчейне» — у событий с транзакцией, и «Скрыть».
 */
function itemMenu(item: NotificationItem): { key: string; label: string }[] {
  const menu: { key: string; label: string }[] = []
  if (notificationTarget(item, notificationsStore.getEnrichment(item).comment).kind !== 'none') {
    menu.push({ key: `open:${item.id}`, label: t('header.open') })
  }
  if (isTxid(item.id)) menu.push({ key: `chain:${item.id}`, label: t('chainInfo.action') })
  menu.push({ key: `hide:${item.id}`, label: t('header.hideNotification') })
  return menu
}

function onItemMenuClick({ key }: { key: string | number }): void {
  const [action, ...rest] = String(key).split(':')
  const id = rest.join(':')
  if (action === 'open') {
    const item = list.value.find((n) => n.id === id)
    if (item) void openItem(item)
    return
  }
  if (action === 'chain') {
    // Транзакция события: перевод, оценка, комментарий, подписка.
    emit('close')
    useChainInfoStore().open({ kind: 'tx', txid: id })
    return
  }
  notificationsStore.hideNotification(id)
}
</script>
