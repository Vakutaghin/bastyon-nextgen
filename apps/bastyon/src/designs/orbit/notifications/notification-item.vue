<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Check,
  Ellipsis,
  ThumbsUp,
  ThumbsDown,
  Reply,
  LoaderCircle,
  Star,
  MessageCircle,
  Repeat2,
  Coins,
  UserPlus,
  Bell,
} from '@lucide/vue'
import { notificationTypeLabelKey } from '@/features/notifications/notification-type-label'
import { compressedNumber } from '@/features/posts/comments/helpers'
import { isReplyableNotification } from '@/stores/notification-target'
import type { NotificationItem } from '@/stores/notifications-store'
import { userMarkOf } from '@/services/user-marks'
import OrbitButton from '../controls/orbit-button.vue'
import AccountSummary from '../controls/account-summary.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { useNotices } from './use-notices'

const props = defineProps<{ item: NotificationItem }>()
const { t } = useI18n()
const {
  store,
  openingId,
  openActor,
  openItem,
  canOpen,
  menu,
  select,
  voting,
  votableComment,
  vote,
  isSeen,
  formatTime,
  getDisplayName,
  actorAddress,
  avatarOf,
  getActionLine,
  getRatingDisplay,
  getPostCaption,
  getCommentDisplay,
  isCommentLong,
  isExpanded,
  toggleExpand,
} = useNotices()
const icons = {
  rating: Star,
  like: Star,
  comment: MessageCircle,
  repost: Repeat2,
  tip: Coins,
  subscribe: UserPlus,
  mention: Bell,
  other: Bell,
}
const comment = computed(() => votableComment(props.item))
const scores = computed(() =>
  comment.value ? voting.commentScores(comment.value) : { up: 0, down: 0 }
)
const name = computed(() => getDisplayName(props.item))
const actor = computed(() => actorAddress(props.item))
const compact = (n: number) => (n ? compressedNumber(n) || String(n) : '0')
</script>
<template>
  <li
    data-testid="notification-item"
    :data-new="!isSeen(item)"
    :aria-busy="openingId === item.id || undefined"
  >
    <div class="line">
      <div v-if="store.isActorPending(item)" class="actor" data-testid="actor-name-skeleton">
        <OrbitSkeleton :rows="1" />
      </div>
      <component
        :is="actor ? 'button' : 'div'"
        v-else
        class="actor"
        :type="actor ? 'button' : undefined"
        :aria-label="actor ? t('header.openActorProfile', { name }) : undefined"
        @click="actor && openActor(item)"
      >
        <AccountSummary
          :title="name"
          :image="avatarOf(item)"
          :mark="userMarkOf(actor)"
          :detail="formatTime(item)"
        />
      </component>
      <LoaderCircle
        v-if="openingId === item.id"
        class="spinner"
        :size="17"
        :aria-label="t('header.loading')"
      />
      <OrbitMenu
        compact
        :label="t('header.more')"
        :items="menu(item)"
        @select="select(item, $event)"
        ><Ellipsis :size="20"
      /></OrbitMenu>
    </div>
    <component
      :is="canOpen(item) ? 'button' : 'div'"
      :type="canOpen(item) ? 'button' : undefined"
      class="body"
      @click="canOpen(item) && openItem(item)"
    >
      <span class="headline"
        ><span class="kind" :data-type="item.type"
          ><component :is="icons[item.type] || Bell" :size="15" />{{
            t(notificationTypeLabelKey(item))
          }}</span
        >
        <span>{{ getActionLine(item) }}</span></span
      >
      <strong
        v-if="item.type === 'rating' && item.upvoteVal != null"
        :class="{ negative: !getRatingDisplay(item).positive }"
        >{{ getRatingDisplay(item).label }}</strong
      >
      <strong v-if="item.description">{{ item.description }}</strong>
      <span v-if="getCommentDisplay(item)" class="comment">{{ getCommentDisplay(item) }}</span>
      <small v-if="getPostCaption(item)" class="caption"
        >{{ t('header.postLabel') }} {{ getPostCaption(item) }}</small
      >
    </component>
    <div v-if="isCommentLong(item) || isReplyableNotification(item)" class="row">
      <OrbitButton
        v-if="isCommentLong(item)"
        variant="ghost"
        :aria-expanded="isExpanded(item.id)"
        @click="toggleExpand(item.id)"
        >{{ t(isExpanded(item.id) ? 'header.collapse' : 'header.showFull') }}</OrbitButton
      >
      <template v-if="isReplyableNotification(item)">
        <OrbitButton variant="soft" :disabled="openingId !== null" @click="openItem(item, true)"
          ><Reply :size="16" />{{ t('header.reply') }}</OrbitButton
        >
        <span v-if="comment" data-testid="notification-votes" class="votes">
          <OrbitButton
            variant="ghost"
            data-testid="notification-like"
            :disabled="!voting.commentCanClickLike(comment)"
            :aria-pressed="voting.isCommentLiked(comment)"
            :aria-label="t('header.likeComment', { n: scores.up })"
            @click="vote(item, 1)"
            ><ThumbsUp :size="16" />{{ compact(scores.up) }}</OrbitButton
          >
          <OrbitButton
            variant="ghost"
            data-testid="notification-dislike"
            :disabled="!voting.commentCanClickDislike(comment)"
            :aria-pressed="voting.isCommentDisliked(comment)"
            :aria-label="t('header.dislikeComment', { n: scores.down })"
            @click="vote(item, -1)"
            ><ThumbsDown :size="16" />{{ compact(scores.down) }}</OrbitButton
          >
        </span>
        <small v-if="store.answeredIds.has(item.id)"
          ><Check :size="16" />{{ t('header.answered') }}</small
        >
      </template>
    </div>
  </li>
</template>
