<script setup lang="ts">
import { computed, onMounted, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw, MessageCircle } from '@lucide/vue'
import { useDiscussion } from '@/features/posts/comments/use-discussion'
import { useCommentTarget } from '@/features/posts/comments/use-comment-target'
import { COMMENTS_PAGE_SIZE } from '@/features/posts/comments/consts'
import type { AdaptedPost } from '@/types/adapted-post'
import { parsePoll } from '@/helpers/content/poll'
import OrbitMenu from '../overlays/orbit-menu.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { provideCommentActions } from './use-comment-actions'
import CommentComposer from './comment-composer.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import CommentReplies from './comment-replies.vue'
import CommentItem from './comment-item.vue'
import PostPoll from './post-poll.vue'
import { SC_Discussion } from './styled'

const props = defineProps<{
  post: AdaptedPost
  targetCommentId?: string
  targetParentId?: string
  focus?: boolean
  targetReply?: boolean
}>()
const { t } = useI18n()
const discussion = useDiscussion(props)
const {
  postId,
  loader,
  replies,
  visibleComments,
  totalCommentsCount,
  commentSortOptions,
  changeSortOrder,
  remainingCommentsCount,
  composerDisableReason,
} = discussion
const { question, accept, cancel, inlineId, canWrite, openTarget } = provideCommentActions(
  props,
  discussion,
  refresh
)
const { commentsRootRef: root, highlightedCommentId } = useCommentTarget(
  props,
  discussion,
  openTarget
)
const { allComments, allCommentsLoading, allCommentsError, commentsSortOrder, commentsCollapsed } =
  loader
const { isRepliesExpanded } = replies

const poll = computed(() => parsePoll(props.post.settings?.poll))
function locate() {
  if (!props.focus || props.targetCommentId) return
  loader.expandComments()
  void nextTick(() => {
    const raw = root.value
    const el = raw instanceof HTMLElement ? raw : raw?.$el
    el?.scrollIntoView({ block: 'start' })
  })
}
onMounted(async () => {
  if (props.targetCommentId) return
  await loader.loadAllComments()
  locate()
})
watch(() => props.focus, locate)
async function refresh() {
  const expanded = visibleComments.value.filter((c) => isRepliesExpanded(c.id))
  await loader.reloadComments()
  if (allCommentsError.value) return
  for (const parent of expanded) {
    if (!isRepliesExpanded(parent.id)) continue
    await replies.loadReplies(parent.id)
  }
}
</script>
<template>
  <PostPoll
    v-if="poll"
    :poll="poll"
    :post-id="postId"
    :loader="loader"
    :disabled="!!post.pending || !!composerDisableReason"
  />
  <SC_Discussion
    ref="commentsRootRef"
    :aria-label="t('comments.title', { count: totalCommentsCount })"
  >
    <div class="discussion-bar">
      <h3><MessageCircle :size="19" />{{ t('comments.title', { count: totalCommentsCount }) }}</h3>
      <div v-if="!commentsCollapsed" class="discussion-sort">
        <OrbitMenu
          :label="t('comments.sortLabel')"
          :items="
            commentSortOptions.map(({ value, label }) => ({
              id: value,
              label,
              checked: value === commentsSortOrder,
            }))
          "
          @select="changeSortOrder"
        >
          <span>{{
            commentSortOptions.find((item) => item.value === commentsSortOrder)?.label
          }}</span>
        </OrbitMenu>
      </div>
      <OrbitButton
        v-if="!commentsCollapsed"
        variant="ghost"
        :busy="allCommentsLoading"
        :icon-label="t('comments.refresh')"
        @click="refresh"
        ><RefreshCw :size="17"
      /></OrbitButton>
    </div>
    <OrbitButton v-if="commentsCollapsed" variant="soft" @click="loader.expandComments">{{
      t('comments.expand', { count: totalCommentsCount })
    }}</OrbitButton>
    <template v-else>
      <div v-if="allCommentsError" role="alert">
        {{ t('chat.loadFailed') }}
        <OrbitButton variant="soft" @click="refresh">{{ t('postCard.retry') }}</OrbitButton>
      </div>
      <OrbitSkeleton v-if="!allComments && allCommentsLoading" :rows="2" />
      <span v-else-if="allComments && !visibleComments.length" role="status">{{
        t('sidebar.noComments')
      }}</span>
      <div v-for="comment in visibleComments" :key="comment.id" class="branch">
        <CommentItem :comment="comment" :highlight="highlightedCommentId === comment.id" />
        <CommentReplies :comment="comment" :replies="replies" :highlight="highlightedCommentId" />
      </div>
      <div v-if="visibleComments.length" class="discussion-bar">
        <OrbitButton
          v-if="remainingCommentsCount"
          variant="soft"
          @click="loader.showMoreComments"
          >{{ t('comments.loadMore') }}</OrbitButton
        >
        <OrbitButton
          v-if="remainingCommentsCount > COMMENTS_PAGE_SIZE"
          variant="ghost"
          @click="loader.showAllComments"
          >{{ t('comments.showAll') }}</OrbitButton
        >
        <OrbitButton variant="ghost" @click="loader.collapseComments">{{
          t('comments.collapse')
        }}</OrbitButton>
      </div>
    </template>
    <span v-if="composerDisableReason">{{ composerDisableReason.message }}</span>
    <CommentComposer v-else-if="canWrite && !inlineId" />
    <OrbitDialog v-if="question" :open="true" :title="question.title" @update:open="cancel">
      {{ question.content }}
      <template #actions>
        <OrbitButton variant="ghost" @click="cancel">{{ question.cancelText }}</OrbitButton>
        <OrbitButton :variant="question.danger ? 'danger' : 'primary'" @click="accept">{{
          question.okText
        }}</OrbitButton>
      </template>
    </OrbitDialog>
  </SC_Discussion>
</template>
