<template>
  <component
    :is="wrapper"
    :data-comment-id="comment.id"
    :class="{
      'is-pending': isCommentPending(comment),
      'is-mine': isMyComment(comment),
      'is-highlighted': comment.id === highlightedCommentId,
    }"
  >
    <router-link :to="getCommentProfileLink(comment)">
      <CommentAvatar
        :url="getCommentAvatarUrl(comment.userprofile) ?? userAvatar(comment.address)"
        :name="authorName"
        :address="comment.address"
        :profile="comment.userprofile"
        :mark-size="level === 1 ? 14 : 12"
      />
    </router-link>

    <SC_CommentContent>
      <SC_CommentMeta>
        <router-link :to="getCommentProfileLink(comment)">
          <SC_CommentAuthor>{{ authorName }}</SC_CommentAuthor>
        </router-link>
        <SC_CommentMetaRight>
          <SC_CommentDate :title="formatCommentDateFull(comment.time)">{{
            formatCommentDate(comment.time)
          }}</SC_CommentDate>
          <SC_TxStatusBadge v-if="isCommentPending(comment)" :title="t('comments.txPending')">
            <ClockCircleOutlined />
            <span>{{ t('comments.txPendingShort') }}</span>
          </SC_TxStatusBadge>
          <SC_TxStatusBadge
            v-else-if="isCommentRejected(comment)"
            class="tx-status--rejected"
            :title="t('comments.txRejected')"
          >
            <StopOutlined />
            <span>{{ t('comments.txRejectedShort') }}</span>
          </SC_TxStatusBadge>
          <SC_EditedMark
            v-else-if="!isCommentDeleted(comment) && isCommentEdited(comment)"
            :title="t('comments.edited')"
          >
            <EditOutlined />
          </SC_EditedMark>
          <CommentMenu
            v-if="canShowMenu(comment)"
            :can-edit="canEditComment(comment)"
            :can-delete="canDeleteComment(comment)"
            :can-share="canShareComment(comment)"
            :can-chain-info="canShareComment(comment)"
            :can-block="canBlockUser(comment)"
            :can-donate="canDonateComment(comment)"
            :can-report="canReportComment(comment)"
            :is-blocked="isUserBlocked(comment)"
            :block-pending="isBlockPending(comment)"
            @action="(a) => onCommentMenuAction(comment, a)"
          />
        </SC_CommentMetaRight>
      </SC_CommentMeta>

      <SC_CommentDeleted v-if="isCommentDeleted(comment)">
        {{ t('comments.deleted') }}
      </SC_CommentDeleted>
      <CommentEditForm
        v-else-if="isEditingComment(comment)"
        :edit-draft="editDraft"
        :initial-draft="editInitialDraft"
        :edit-submitting="editSubmitting"
        @update:edit-draft="(v) => (editDraft = v)"
        @request-close="requestCloseEdit"
        @save="submitEdit"
      />
      <SC_HiddenBanner v-else-if="shouldHideContent(comment)">
        <span>{{ t(hiddenLabelKey(comment)) }}</span>
        <SC_RevealBtn type="button" @click.stop.prevent="revealHiddenComment(comment)">
          {{ t('comments.showAnyway') }}
        </SC_RevealBtn>
      </SC_HiddenBanner>
      <CommentText
        v-else
        :html="formatCommentMessageHtml(comment)"
        :force-expanded="comment.id === highlightedCommentId"
      />

      <SC_CommentImages
        v-if="
          !isCommentDeleted(comment) &&
          !isEditingComment(comment) &&
          !shouldHideContent(comment) &&
          getCommentImagesList(comment).length > 0
        "
      >
        <PostCardImages :images="getCommentImagesList(comment)" />
      </SC_CommentImages>

      <SC_CommentActions
        v-if="
          canInteractWithComment(comment) &&
          !isEditingComment(comment) &&
          !shouldHideContent(comment)
        "
      >
        <button
          type="button"
          :class="[
            'comment-score',
            {
              'comment-score--voted': isCommentLiked(comment),
              'comment-score--clickable': commentCanClickLike(comment),
            },
          ]"
          @click.stop.prevent="onCommentScoreUp(comment)"
        >
          👍 {{ formatScore(commentScores(comment).up) }}
        </button>

        <button
          type="button"
          :class="[
            'comment-score',
            {
              'comment-score--voted': isCommentDisliked(comment),
              'comment-score--clickable': commentCanClickDislike(comment),
            },
          ]"
          @click.stop.prevent="onCommentScoreDown(comment)"
        >
          👎 {{ formatScore(commentScores(comment).down) }}
        </button>
        <SC_CommentRepliesLink
          v-if="level === 1 && replyCount(comment) > 0"
          type="button"
          @click.stop.prevent="onRepliesClick(comment)"
        >
          {{ t('comments.replies', { count: replyCount(comment) }) }}
        </SC_CommentRepliesLink>
        <button type="button" @click.stop.prevent="onReply">
          {{ t('comments.reply') }}
        </button>
        <button type="button" @click.stop.prevent="onReplyToAuthor">
          {{ t('comments.replyToAuthor') }}
        </button>
      </SC_CommentActions>
    </SC_CommentContent>
  </component>
</template>

<script setup lang="ts">
// Узел комментария: аватар + мета + тело + изображения + действия.
// Используется для корневых комментариев (level 1, обёртка SC_CommentRow) и
// ответов второго уровня (level 2, обёртка SC_CommentItem). Отличие — обёртка
// (у ответа аватар и значок меньше), ссылка «Ответы» (только level 1) и
// адресат reply-хендлеров. Всё остальное и все хелперы берутся из контекста
// дерева комментариев (provide/inject).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ClockCircleOutlined, StopOutlined, EditOutlined } from '@/components/icons'

import type { GetComment } from '@/types/rpc-responses/get-comments'
import PostCardImages from '@/b-components/content/post-card/components/post-card-images/post-card-images.vue'
import CommentAvatar from './comment-avatar.vue'
import CommentMenu from './comment-menu.vue'
import CommentEditForm from './comment-edit-form.vue'
import CommentText from './comment-text.vue'
import { getCommentAvatarUrl, getCommentProfileLink } from '@/features/posts/comments/helpers'
import { userAvatar, userName } from '@/services/user-names'
import {
  SC_CommentItem,
  SC_CommentRow,
  SC_CommentAuthor,
  SC_CommentContent,
  SC_CommentMeta,
  SC_CommentMetaRight,
  SC_CommentDate,
  SC_CommentImages,
  SC_CommentDeleted,
  SC_HiddenBanner,
  SC_RevealBtn,
  SC_EditedMark,
  SC_TxStatusBadge,
  SC_CommentActions,
  SC_CommentRepliesLink,
} from './styled'
import { useCommentTree } from './comment-tree-context'

const props = defineProps<{
  comment: GetComment
  /** 1 — корневой комментарий, 2 — ответ. Влияет на обёртку и reply-хендлеры. */
  level: 1 | 2
}>()

const { t } = useI18n()

// У удалённого аккаунта нода присылает заглушку без имени, а у комментариев
// из других источников профиля может не быть вовсе: имя догружается.
const authorName = computed<string>(() =>
  userName(props.comment.address, props.comment.userprofile)
)

const ctx = useCommentTree()
const { onCommentMenuAction, highlightedCommentId } = ctx
const {
  formatScore,
  formatCommentDate,
  formatCommentDateFull,
  formatCommentMessageHtml,
  isCommentEdited,
  getCommentImagesList,
} = ctx.display
const {
  isCommentLiked,
  isCommentDisliked,
  commentScores,
  commentCanClickLike,
  commentCanClickDislike,
  onCommentScoreUp,
  onCommentScoreDown,
} = ctx.scoring
const {
  isCommentPending,
  isCommentRejected,
  isCommentDeleted,
  isEditingComment,
  canShowMenu,
  canEditComment,
  canDeleteComment,
  canShareComment,
  canBlockUser,
  canDonateComment,
  canReportComment,
  isUserBlocked,
  isBlockPending,
  canInteractWithComment,
  editDraft,
  editInitialDraft,
  editSubmitting,
  requestCloseEdit,
  submitEdit,
} = ctx.editDelete
const { shouldHideContent, hiddenLabelKey, revealHiddenComment, isMyComment } = ctx.visibility
const { onRepliesClick, replyCount } = ctx.replies

const wrapper = computed(() => (props.level === 1 ? SC_CommentRow : SC_CommentItem))

function onReply(): void {
  if (props.level === 1) ctx.form.onReplyToFirstLevel(props.comment)
  else ctx.form.onReplyToSecondLevel(props.comment)
}
function onReplyToAuthor(): void {
  if (props.level === 1) ctx.form.onReplyToAuthorFirstLevel(props.comment)
  else ctx.form.onReplyToComment(props.comment)
}
</script>
