<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Link2, ThumbsUp, ThumbsDown, Ellipsis, Clock3, CircleAlert } from '@lucide/vue'
import { useCommentActions } from './use-comment-actions'
import OrbitMenu from '../overlays/orbit-menu.vue'
import CommentComposer from './comment-composer.vue'
import CommentEdit from './comment-edit.vue'
import { useCommentsStore } from '@/stores/comments-store'
import type { GetComment } from '@/types/rpc-responses/get-comments'
import {
  getCommentImages,
  getCommentMessageText,
  getCommentAvatarUrl,
  getInitial,
  formatCommentDateAndTime,
} from '@/features/posts/comments/helpers'
import { formatTimeCompact } from '@/helpers/common/date-formatter'
import { isTxid } from '@/helpers/content/txid'
import { commentUrl, publicShareOrigin } from '@/helpers/common/share-origin'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { useTorMedia } from '@/composables/use-tor-media'
import { splitLinks, useCopyLink } from './content-links'
import PhotoGrid from '../media/photo-grid.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Comment } from './styled'

const props = defineProps<{ comment: GetComment; highlight: boolean }>()
const { t } = useI18n()
const { mediaBlocked } = useTorMedia()
const store = useCommentsStore()
const {
  editDelete: edit,
  visibility,
  scoring,
  reply,
  inlineId,
  canWrite,
  authenticated,
  onCommentMenuAction,
  form,
} = useCommentActions()
const { shouldHideContent, hiddenLabelKey, revealHiddenComment, isMyComment } = visibility
const deleted = computed(() => edit.isCommentDeleted(props.comment))
const scores = computed(() => scoring.commentScores(props.comment))
const canRate = computed(
  () =>
    authenticated.value &&
    !isMyComment(props.comment) &&
    !scoring.commentScoreSubmitting.value &&
    scoring.commentCanClickLike(props.comment)
)
const menu = computed(() => {
  const c = props.comment
  if (!edit.canInteractWithComment(c)) return []
  const items = []
  if (isTxid(c.id)) items.push({ id: 'chain', label: t('chainInfo.action') })
  if (!authenticated.value) return items
  if (edit.canShareComment(c)) items.push({ id: 'chat', label: t('shareToChat.action') })
  if (edit.canDonateComment(c)) items.push({ id: 'donate', label: t('donate.tip') })
  if (edit.canReportComment(c) && isTxid(c.id))
    items.push({ id: 'report', label: t('report.action') })
  if (canWrite.value && !shouldHideContent(c))
    items.push({
      id: 'mention',
      label: t('comments.replyToAuthor'),
      disabled: form.replySubmitting.value,
    })
  if (edit.canEditComment(c))
    items.push({ id: 'edit', label: t('comments.edit'), disabled: !!edit.editingCommentId.value })
  if (edit.canDeleteComment(c))
    items.push({
      id: 'delete',
      label: t('comments.delete'),
      disabled: !!edit.commentDeleteSubmitting.value || edit.isEditingComment(c),
    })
  if (edit.canBlockUser(c))
    items.push({
      id: 'block',
      label: t(edit.isUserBlocked(c) ? 'comments.unblock' : 'comments.block'),
      disabled: edit.isBlockPending(c),
    })
  return items
})
function action(id: string) {
  const c = props.comment
  if (!menu.value.some((item) => item.id === id && !item.disabled)) return
  if (id === 'chain' || id === 'report' || id === 'donate' || id === 'chat')
    onCommentMenuAction(c, id)
  if (id === 'mention') reply(c, true)
  if (id === 'edit') edit.openEditComment(c)
  if (id === 'delete') edit.confirmDeleteComment(c)
  if (id === 'block') {
    if (edit.isUserBlocked(c)) void edit.unblockUser(c)
    else edit.confirmBlockUser(c)
  }
}
const name = computed(() => props.comment.userprofile?.name || props.comment.address)
const avatar = computed(() =>
  mediaBlocked.value ? null : safeHttpImageUrl(getCommentAvatarUrl(props.comment.userprofile))
)
const parts = computed(() =>
  splitLinks(store.editedMessages[props.comment.id] ?? getCommentMessageText(props.comment))
)
const images = computed(() =>
  mediaBlocked.value
    ? []
    : getCommentImages(props.comment)
        .map(safeHttpImageUrl)
        .filter((url): url is string => !!url)
)
const { feedback, copy } = useCopyLink(() =>
  commentUrl(publicShareOrigin(), props.comment.postid, props.comment)
)
</script>
<template>
  <SC_Comment :data-comment-id="comment.id" :data-highlighted="highlight">
    <div class="byline">
      <router-link :to="'/' + encodeURIComponent(comment.address)">
        <b
          >{{ getInitial(name)
          }}<img
            v-if="avatar"
            :src="avatar"
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            @error="($event.target as HTMLImageElement).hidden = true"
        /></b>
        <strong>{{ name }}</strong></router-link
      >
      <time :title="formatCommentDateAndTime(comment.time)">{{
        formatTimeCompact(comment.time)
      }}</time>
      <small v-if="edit.isCommentPending(comment)" :title="t('comments.txPending')"
        ><Clock3 :size="14" /> {{ t('comments.txPendingShort') }}</small
      >
      <small
        v-else-if="edit.isCommentRejected(comment)"
        role="alert"
        :title="t('comments.txRejected')"
        ><CircleAlert :size="14" /> {{ t('comments.txRejectedShort') }}</small
      >
      <OrbitButton
        v-if="edit.canShareComment(comment)"
        variant="ghost"
        :icon-label="t('postCard.copyLink')"
        :title="t('postCard.copyLink')"
        @click="copy"
        ><Link2 :size="16"
      /></OrbitButton>
      <OrbitMenu
        v-if="menu.length"
        :items="menu"
        :label="t('comments.actions')"
        compact
        @select="action"
        ><Ellipsis :size="20"
      /></OrbitMenu>
    </div>
    <small v-if="feedback" role="status">{{ t(feedback) }}</small>
    <span v-if="deleted">{{ t('comments.deleted') }}</span>
    <div v-else-if="shouldHideContent(comment)">
      {{ t(hiddenLabelKey(comment)) }}
      <OrbitButton variant="soft" @click="revealHiddenComment(comment)">{{
        t('comments.showAnyway')
      }}</OrbitButton>
    </div>
    <template v-else>
      <CommentEdit v-if="edit.isEditingComment(comment)" />
      <p v-else dir="auto">
        <template v-for="(part, i) in parts" :key="i"
          ><a
            v-if="part.href"
            :href="part.href"
            :target="part.external ? '_blank' : undefined"
            rel="noopener noreferrer ugc"
            draggable="false"
            >{{ part.text }}</a
          ><template v-else>{{ part.text }}</template></template
        >
      </p>
      <PhotoGrid v-if="images.length" :images="images" />
      <div
        v-if="edit.canInteractWithComment(comment) && !edit.isEditingComment(comment)"
        class="scores"
      >
        <OrbitButton
          v-if="canWrite"
          variant="ghost"
          :disabled="form.replySubmitting.value"
          @click="reply(comment)"
          >{{ t('comments.reply') }}</OrbitButton
        >
        <OrbitButton
          :variant="scoring.isCommentLiked(comment) ? 'soft' : 'ghost'"
          :disabled="!canRate"
          :aria-pressed="scoring.isCommentLiked(comment)"
          :aria-label="t('header.likeComment', { n: scores.up })"
          @click="scoring.onCommentScoreUp(comment)"
          ><ThumbsUp :size="16" />{{ scores.up }}</OrbitButton
        >
        <OrbitButton
          :variant="scoring.isCommentDisliked(comment) ? 'soft' : 'ghost'"
          :disabled="!canRate"
          :aria-pressed="scoring.isCommentDisliked(comment)"
          :aria-label="t('header.dislikeComment', { n: scores.down })"
          @click="scoring.onCommentScoreDown(comment)"
          ><ThumbsDown :size="16" />{{ scores.down }}</OrbitButton
        >
        <small
          v-if="comment.edit || comment.timeUpd > comment.time || store.editedMessages[comment.id]"
          >{{ t('comments.edited') }}</small
        >
      </div>
    </template>
    <CommentComposer v-if="canWrite && inlineId === comment.id" />
  </SC_Comment>
</template>
