<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ChevronDown, ChevronUp } from '@lucide/vue'
import type { GetComment } from '@/types/rpc-responses/get-comments'
import type { useCommentsReplies } from '@/features/posts/comments/composables/use-comments-replies'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitButton from '../controls/orbit-button.vue'
import CommentItem from './comment-item.vue'
const props = defineProps<{
  comment: GetComment
  replies: ReturnType<typeof useCommentsReplies>
  highlight?: string | null
}>()
const { t } = useI18n()
const { isRepliesLoading, isRepliesExpanded, getReplies, replyCount, onRepliesClick, failed } =
  props.replies
</script>
<template>
  <OrbitButton
    v-if="replyCount(comment) || isRepliesExpanded(comment.id)"
    variant="ghost"
    :aria-expanded="isRepliesExpanded(comment.id)"
    @click="onRepliesClick(comment)"
  >
    <component :is="isRepliesExpanded(comment.id) ? ChevronUp : ChevronDown" :size="16" />
    {{
      isRepliesExpanded(comment.id)
        ? t('comments.collapseReplies')
        : t('comments.replies', { count: replyCount(comment) })
    }}
  </OrbitButton>
  <div v-if="isRepliesExpanded(comment.id)" class="replies">
    <OrbitSkeleton v-if="isRepliesLoading(comment.id)" :rows="1" />
    <div v-else-if="failed[comment.id]" role="alert">
      {{ t('chat.loadFailed') }}
      <OrbitButton variant="soft" @click="replies.loadReplies(comment.id)">{{
        t('postCard.retry')
      }}</OrbitButton>
    </div>
    <span v-else-if="!getReplies(comment.id).length">{{ t('sidebar.noComments') }}</span>
    <CommentItem
      v-for="reply in getReplies(comment.id)"
      :key="reply.id"
      :comment="reply"
      :highlight="highlight === reply.id"
    />
  </div>
</template>
