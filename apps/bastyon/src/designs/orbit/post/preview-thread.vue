<script setup lang="ts">
import { watch } from 'vue'
import { useDiscussion } from '@/features/posts/comments/use-discussion'
import type { GetComment } from '@/types/rpc-responses/get-comments'
import type { AdaptedPost } from '@/types/adapted-post'
import { provideCommentActions } from './use-comment-actions'
import CommentComposer from './comment-composer.vue'
import CommentReplies from './comment-replies.vue'
import Confirmation from '../actions/confirmation.vue'
import { SC_Discussion } from './styled'

const props = defineProps<{
  post: AdaptedPost
  comment: GetComment
  request: { action: 'reply' | 'mention' | 'expand' }
}>()
// Форму и подписки создаем только после действия. Список корневых комментариев не нужен.
const discussion = useDiscussion(props)
const { replies, composerDisableReason } = discussion
const { reply, question, form, inlineId, canWrite } = provideCommentActions(
  props,
  discussion,
  () => replies.loadReplies(props.comment.id),
  () => props.comment
)
watch(
  () => props.request,
  ({ action }) => {
    if (action === 'expand') replies.onRepliesClick(props.comment)
    else reply(props.comment, action === 'mention')
  },
  { immediate: true }
)
</script>
<template>
  <SC_Discussion
    v-if="
      composerDisableReason ||
      !form.isRootReplyActive.value ||
      replies.replyCount(comment) ||
      replies.isRepliesExpanded(comment.id) ||
      question
    "
  >
    <span v-if="composerDisableReason && request.action !== 'expand'">{{
      composerDisableReason.message
    }}</span>
    <CommentComposer
      v-if="canWrite && !form.isRootReplyActive.value && (!inlineId || inlineId === comment.id)"
    />
    <CommentReplies :comment="comment" :replies="replies" />
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
  </SC_Discussion>
</template>
