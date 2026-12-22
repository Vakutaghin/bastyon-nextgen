<template>
  <SC_CommentsPreview ref="commentsRootRef">
    <h3>{{ t('comments.title', { count: totalCommentsCount }) }}</h3>

    <!-- Компактный вид: комментарии ещё не загружены -->
    <template v-if="!allComments">
      <LastCommentPreview v-if="hasUserComments" :post="post" />

      <SC_CommentsActionsRow v-if="moreThanPreview || allCommentsLoading">
        <SC_CommentsActionsLeft>
          <SC_CommentsLoading v-if="allCommentsLoading" class="initial">
            <LoadingOutlined spin />
          </SC_CommentsLoading>

          <template v-else>
            <!-- Без числа: сколько их на самом деле, до загрузки неизвестно.
                 Единственный комментарий уже виден выше — загружать нечего. -->
            <SC_ShowCommentsBtn
              v-if="moreThanPreview"
              type="button"
              @click.stop.prevent="expandFromPreview(false)"
            >
              {{ t('comments.loadMore') }}
            </SC_ShowCommentsBtn>

            <SC_ShowCommentsBtnSecondary
              v-if="moreThanFirstPage"
              type="button"
              @click.stop.prevent="expandFromPreview(true)"
            >
              {{ t('comments.showAll') }}
            </SC_ShowCommentsBtnSecondary>
          </template>
        </SC_CommentsActionsLeft>
      </SC_CommentsActionsRow>
    </template>

    <!-- Компактный вид: комментарии загружены, но свернуты -->
    <template v-else-if="commentsCollapsed">
      <LastCommentPreview v-if="hasUserComments" :post="post" />

      <SC_ShowCommentsBtn type="button" @click.stop.prevent="expandComments">
        {{ t('comments.expand', { count: actualCommentsCount }) }}
      </SC_ShowCommentsBtn>
    </template>

    <!-- Развёрнутый вид: сортировка + список с пагинацией -->
    <template v-else>
      <SC_CommentsSortRow>
        <label for="comments-sort">{{ t('comments.sortLabel') }}</label>
        <SC_CommentsSortSelect>
          <Select
            id="comments-sort"
            size="middle"
            :value="commentsSortOrder"
            :options="commentSortOptions"
            @change="changeSortOrder"
          />
        </SC_CommentsSortSelect>
        <SC_RefreshBtn
          type="button"
          :disabled="allCommentsLoading"
          :title="t('comments.refresh')"
          @click.stop.prevent="refreshComments"
        >
          <LoadingOutlined v-if="allCommentsLoading" class="comment-spinner" spin />
          <SyncOutlined v-else />
        </SC_RefreshBtn>
      </SC_CommentsSortRow>

      <SC_CommentWithReplies v-for="comment in visibleComments" :key="comment.id">
        <CommentCard :comment="comment" :level="1" />

        <!-- Плашка ответа под комментарием первого уровня -->
        <SC_ReplyPanelNested v-if="isReplyPanelOpen(comment.id)">
          <BoundReplyPanel />
        </SC_ReplyPanelNested>

        <!-- Ветка ответов второго уровня -->
        <template v-if="isRepliesExpanded(comment.id)">
          <SC_ShowCommentsBtn
            v-if="failed[comment.id]"
            type="button"
            @click.stop.prevent="replies.loadReplies(comment.id)"
            >{{ t('postCard.retry') }}</SC_ShowCommentsBtn
          >
          <SC_CommentReplies v-if="getReplies(comment.id).length > 0">
            <SC_ReplyItemWrapper v-for="reply in getReplies(comment.id)" :key="reply.id">
              <CommentCard :comment="reply" :level="2" />
              <!-- Плашка ответа под комментарием второго уровня -->
              <SC_ReplyPanelNestedLevel2 v-if="isReplyPanelOpen(reply.id)">
                <BoundReplyPanel />
              </SC_ReplyPanelNestedLevel2>
            </SC_ReplyItemWrapper>
          </SC_CommentReplies>
          <SC_CommentRepliesToggle
            v-if="!isRepliesLoading(comment.id)"
            type="button"
            @click.stop.prevent="toggleRepliesExpanded(comment.id)"
          >
            {{
              getReplies(comment.id).length > 0
                ? t('comments.collapseReplies')
                : t('comments.collapse')
            }}
          </SC_CommentRepliesToggle>
          <SC_CommentsLoading v-if="isRepliesLoading(comment.id)">
            <LoadingOutlined spin />
          </SC_CommentsLoading>
        </template>
      </SC_CommentWithReplies>

      <SC_CommentsActionsRow>
        <SC_CommentsActionsLeft>
          <!-- Комментарии уже загружены целиком: кнопка есть, только если правда есть ещё. -->
          <SC_ShowCommentsBtn
            v-if="hasMoreCommentsToShow"
            type="button"
            @click.stop.prevent="showMoreComments"
          >
            {{ t('comments.loadMore') }}
          </SC_ShowCommentsBtn>

          <SC_ShowCommentsBtnSecondary
            v-if="remainingCommentsCount > COMMENTS_PAGE_SIZE"
            type="button"
            @click.stop.prevent="showAllComments"
          >
            {{ t('comments.showAll') }}
          </SC_ShowCommentsBtnSecondary>
        </SC_CommentsActionsLeft>

        <SC_ShowCommentsBtnCollapse type="button" @click.stop.prevent="collapseComments">
          {{ t('comments.collapse') }}
        </SC_ShowCommentsBtnCollapse>
      </SC_CommentsActionsRow>
    </template>

    <!-- Запрет публикации (лимит/репутация/удалённый аккаунт/не авторизован) -->
    <SC_ComposerDisabled v-if="composerDisableReason">
      {{ composerDisableReason.message }}
    </SC_ComposerDisabled>

    <!-- Бар «написать комментарий к посту» -->
    <SC_ReplyPanel v-else-if="isRootReplyActive">
      <div v-if="currentUserAvatarUrl" class="reply-avatar">
        <img
          :src="currentUserAvatarUrl"
          :alt="t('comments.yourAvatar')"
          loading="lazy"
          decoding="async"
        />
      </div>
      <div v-else class="reply-avatar-placeholder">{{ currentUserInitial }}</div>
      <SC_ReplyInputWrap>
        <SC_ReplyTextarea
          :key="'root-' + replyPanelKey"
          ref="rootReplyTextareaRef"
          :value="isRootReplyActive ? replyDraft : ''"
          :placeholder="t('comments.composerPlaceholder')"
          :aria-label="t('comments.composerPlaceholder')"
          rows="2"
          :readonly="replyUploading"
          @input="
            (e) => {
              if (isRootReplyActive) handleRootReplyInput(e)
            }
          "
          @focus="onComposerFocus"
          @keydown="handleReplyKeydown"
          @paste="handleReplyPaste"
        />
        <SC_MentionList
          ref="rootMentionListRef"
          v-if="showMentionList && filteredMentionUsers.length > 0 && isRootReplyActive"
          v-anchored="FIELD_LIST"
        >
          <SC_MentionItem
            v-for="(u, idx) in filteredMentionUsers"
            :key="u.address"
            type="button"
            :class="{ 'mention-item--highlighted': mentionHighlightIndex === idx }"
            @click.stop.prevent="selectMentionUser(u)"
          >
            {{ u.name }}
          </SC_MentionItem>
        </SC_MentionList>
        <CommentImageStrip
          :images="replyImages"
          :processing="replyImagesProcessing"
          :locked="replyUploading"
          @remove="removeReplyImage"
        />
        <SC_LengthCounter
          v-if="isRootReplyActive && rootLengthHint"
          :class="{ 'length-counter--bad': rootLengthHint.isOver }"
        >
          {{ rootLengthHint.text }}
        </SC_LengthCounter>
      </SC_ReplyInputWrap>
      <CommentImageAttach :disabled="replyImagesFull || replyUploading" @files="addReplyImages" />
      <Popover v-model:open="emojiOpenRoot" trigger="click" placement="topRight">
        <template #content>
          <CommentEmojiPicker @select="onRootEmojiSelect" />
        </template>
        <SC_EmojiTriggerBtn type="button" :title="t('comments.emoji')" @click.stop>
          <SmileOutlined />
        </SC_EmojiTriggerBtn>
      </Popover>
      <SC_ReplySendBtn
        type="button"
        :title="t('comments.send')"
        :disabled="
          !isRootReplyActive ||
          !hasReplyContent ||
          replySubmitting ||
          !rootLengthValid ||
          replyImagesProcessing > 0
        "
        @click.stop.prevent="sendReply"
      >
        <LoadingOutlined v-if="replySubmitting" class="comment-spinner" spin />
        <SendOutlined v-else />
      </SC_ReplySendBtn>
    </SC_ReplyPanel>
  </SC_CommentsPreview>
</template>

<script setup lang="ts">
import { useClassicCommentTree } from './use-classic-comment-tree'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Popover from '@/components/popover'
import { LoadingOutlined, SendOutlined, SyncOutlined, SmileOutlined } from '@/components/icons'
import Select from '@/components/select'
import { FIELD_LIST, vAnchored } from '@/components/ui-core/anchored'
import { useAutoGrow } from '@/composables/use-auto-grow'
import type { PostForComments } from '@/features/posts/comments/types'
import LastCommentPreview from './last-comment-preview.vue'
import CommentCard from './comment-card.vue'
import BoundReplyPanel from './bound-reply-panel.vue'
import CommentEmojiPicker from './comment-emoji-picker.vue'
import CommentImageAttach from './comment-image-attach.vue'
import CommentImageStrip from './comment-image-strip.vue'
import {
  SC_CommentsPreview,
  SC_CommentWithReplies,
  SC_CommentReplies,
  SC_CommentRepliesToggle,
  SC_ReplyItemWrapper,
  SC_ReplyPanelNested,
  SC_ReplyPanelNestedLevel2,
  SC_ReplyInputWrap,
  SC_ReplyTextarea,
  SC_MentionList,
  SC_MentionItem,
  SC_ReplyPanel,
  SC_ReplySendBtn,
  SC_EmojiTriggerBtn,
  SC_LengthCounter,
  SC_ComposerDisabled,
  SC_ShowCommentsBtn,
  SC_ShowCommentsBtnSecondary,
  SC_ShowCommentsBtnCollapse,
  SC_CommentsActionsRow,
  SC_CommentsActionsLeft,
  SC_CommentsLoading,
  SC_CommentsSortRow,
  SC_CommentsSortSelect,
  SC_RefreshBtn,
} from './styled'
import { COMMENTS_PAGE_SIZE } from '@/features/posts/comments/consts'
export type { PostForComments }

const props = defineProps<{
  post: PostForComments
  /** Deep-link: txid комментария, к которому проскроллить и подсветить (#40/#41). */
  targetCommentId?: string
  /** Deep-link: txid корневого коммента ветки, если цель — ответ (раскрыть ветку). */
  targetParentId?: string
  /** Deep-link: сразу открыть форму ответа на этот комментарий (из уведомления). */
  targetReply?: boolean
}>()

const emit = defineEmits<{
  collapsed: []
  replyToComment: []
  comment: []
}>()

const { t } = useI18n()

const {
  commentSortOptions,
  loader,
  replies,
  visibleComments,
  remainingCommentsCount,
  hasMoreCommentsToShow,
  totalCommentsCount,
  actualCommentsCount,
  hasUserComments,
  moreThanPreview,
  moreThanFirstPage,
  expandFromPreview,
  changeSortOrder,
  composerDisableReason,
  currentUserAvatarUrl,
  currentUserInitial,
  filteredMentionUsers,
  form,
  rootTextarea,
  collapseComments,
  ws,
  onComposerFocus: checkAuthor,
} = useClassicCommentTree(
  props,
  () => emit('comment'),
  () => emit('collapsed')
)

// Деструктурируем композаблы в плоские const'ы — Vue в template распакует ref'ы автоматически.
const {
  allComments,
  allCommentsLoading,
  commentsCollapsed,
  commentsSortOrder,
  expandComments,
  showMoreComments,
  showAllComments,
} = loader

const { failed, getReplies, isRepliesExpanded, isRepliesLoading, toggleRepliesExpanded } = replies

const {
  replyDraft,
  showMentionList,
  mentionHighlightIndex,
  replySubmitting,
  replyUploading,
  replyImages,
  replyImagesProcessing,
  replyImagesFull,
  hasReplyContent,
  replyPanelKey,
  isRootReplyActive,
  rootLengthHint,
  rootLengthValid,
  isReplyPanelOpen,
  onRootBarFocus,
  handleRootReplyInput,
  handleReplyKeydown,
  handleReplyPaste,
  addReplyImages,
  removeReplyImage,
  selectMentionUser,
  insertRootEmoji,
  sendReply,
} = form

useAutoGrow(rootTextarea, () => (isRootReplyActive.value ? replyDraft.value : '') || '')

const emojiOpenRoot = ref(false)
function onRootEmojiSelect(emoji: string): void {
  emojiOpenRoot.value = false
  insertRootEmoji(emoji)
}

// Фокус composer = момент реальной вовлечённости: тут проверяем, не заблокировал
// ли нас автор поста (#34). Кешируется в сторе, поэтому повторный фокус бесплатен.
function onComposerFocus(): void {
  checkAuthor()
  onRootBarFocus()
}

const refreshComments = ws.refresh
</script>
