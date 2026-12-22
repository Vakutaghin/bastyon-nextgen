<script setup lang="ts">
import { computed, ref, shallowRef, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { ThumbsUp, ThumbsDown, CornerDownRight } from '@lucide/vue'
import { useCommentVoting } from '@/features/posts/comments/composables/use-comment-voting'
import { useCommentAccount } from '@/features/posts/comments/use-discussion'
import type { CommentConfirmation } from '@/features/posts/comments/types'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import PhotoGrid from '../media/photo-grid.vue'
import Confirmation from '../actions/confirmation.vue'
import PreviewThread from './preview-thread.vue'
import { asLastComment } from '@/features/posts/comments/last-comment'
import { useCommentVisibility } from '@/features/posts/comments/composables/use-comment-visibility'
import { useCommentsStore } from '@/stores/comments-store'
import { userName } from '@/services/user-names'
import type { AdaptedPost } from '@/types/adapted-post'
import { SC_Preview } from '../actions/styled'
import OrbitButton from '../controls/orbit-button.vue'
const props = defineProps<{ post: AdaptedPost; href: string }>()
const { t } = useI18n()
const account = useCommentAccount()
const { imageBlocked } = useTorMedia()
const images = computed(() =>
  imageBlocked.value
    ? []
    : (last.value?.images ?? []).map(safeHttpImageUrl).filter((url): url is string => !!url)
)
const question = shallowRef<CommentConfirmation>()
onScopeDispose(() => question.value?.onCancel?.())
const voting = useCommentVoting({
  ...account,
  confirm: (options) => {
    question.value = options
  },
})
const scores = computed(() =>
  preview.value ? voting.commentScores(preview.value) : { up: 0, down: 0 }
)
const canVote = computed(
  () =>
    preview.value &&
    account.isUserAuthenticated.value &&
    !isMyComment(preview.value) &&
    !voting.commentScoreSubmitting.value &&
    voting.commentCanClickLike(preview.value)
)
const request = ref<{ action: 'reply' | 'mention' | 'expand' }>()

const store = useCommentsStore()
const last = computed(() => props.post.lastComment)
const preview = computed(() => {
  const item = last.value
  if (!item || store.deletedCommentIds[item.id] || (!item.message && !item.images?.length))
    return null
  return asLastComment({ ...item, message: store.editedMessages[item.id] ?? item.message })
})
const { isMyComment, shouldHideContent, hiddenLabelKey, revealHiddenComment } =
  useCommentVisibility({
    currentUserAddress: account.currentUserAddress,
    isDeleted: (c) => !!store.deletedCommentIds[c.id],
  })
</script>
<template>
  <SC_Preview v-if="last && preview">
    <template v-if="shouldHideContent(preview)">
      {{ t(hiddenLabelKey(preview)) }}
      <OrbitButton variant="ghost" @click="revealHiddenComment(preview)">{{
        t('comments.showAnyway')
      }}</OrbitButton>
    </template>
    <template v-else>
      <a :href="href + '?commentid=' + encodeURIComponent(last.id)">
        <strong>{{ userName(last.address, last.authorName) }}</strong>
        <span class="excerpt" dir="auto">{{ store.editedMessages[last.id] ?? last.message }}</span>
      </a>
      <PhotoGrid v-if="images.length" :images="images" />
      <div class="quick">
        <template v-if="account.isUserAuthenticated.value">
          <OrbitButton variant="ghost" @click="request = { action: 'reply' }">{{
            t('comments.reply')
          }}</OrbitButton>
          <OrbitButton
            variant="ghost"
            :title="t('comments.replyToAuthor')"
            :icon-label="t('comments.replyToAuthor')"
            @click="request = { action: 'mention' }"
            ><CornerDownRight :size="16"
          /></OrbitButton>
        </template>
        <OrbitButton
          :variant="voting.isCommentLiked(preview) ? 'soft' : 'ghost'"
          :disabled="!canVote"
          :aria-pressed="voting.isCommentLiked(preview)"
          :aria-label="t('header.likeComment', { n: scores.up })"
          @click="voting.onCommentScoreUp(preview)"
          ><ThumbsUp :size="16" />{{ scores.up }}</OrbitButton
        >
        <OrbitButton
          :variant="voting.isCommentDisliked(preview) ? 'soft' : 'ghost'"
          :disabled="!canVote"
          :aria-pressed="voting.isCommentDisliked(preview)"
          :aria-label="t('header.dislikeComment', { n: scores.down })"
          @click="voting.onCommentScoreDown(preview)"
          ><ThumbsDown :size="16" />{{ scores.down }}</OrbitButton
        >
        <OrbitButton
          v-if="last.children && !request"
          variant="ghost"
          @click="request = { action: 'expand' }"
          >{{ t('comments.replies', { count: last.children }) }}</OrbitButton
        >
      </div>
      <Confirmation v-if="question" :question="question" @close="question = undefined" />
    </template>
  </SC_Preview>
  <PreviewThread
    v-if="preview && request && !shouldHideContent(preview)"
    :post="post"
    :comment="preview"
    :request="request"
  />
</template>
