<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check } from '@lucide/vue'
import { useAuthStore } from '@/blockchain'
import type { PostPoll } from '@/helpers/content/poll'
import type { useCommentsLoader } from '@/features/posts/comments/composables/use-comments-loader'
import { usePostPollVotes } from '@/features/posts/card/use-post-poll-votes'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Poll } from './styled'

const props = defineProps<{
  poll: PostPoll
  postId: string
  loader: ReturnType<typeof useCommentsLoader>
  disabled: boolean
}>()
const { t } = useI18n()
const auth = useAuthStore()
const { counts, total, pending, myVote, canVote, loaded, loadFailed, vote, failure } =
  usePostPollVotes(toRef(props, 'postId'), toRef(props, 'poll'), {
    comments: props.loader.allComments,
    failed: computed(() => !!props.loader.allCommentsError.value),
    loading: props.loader.allCommentsLoading,
    reload: props.loader.reloadComments,
  })
const results = computed(() => !auth.isUserAuthenticated || myVote.value !== null)
</script>
<template>
  <SC_Poll role="group" :aria-label="t('poll.label')">
    <h3>{{ poll.title }}</h3>
    <template v-for="(option, i) in poll.options" :key="i">
      <div v-if="results">
        <span><Check v-if="myVote === i" :size="16" /> {{ option }}</span>
        <strong v-if="loaded">{{ counts[i] }}</strong>
        <progress v-if="loaded" :aria-label="option" :value="counts[i]" :max="total || 1" />
      </div>
      <OrbitButton v-else variant="soft" :disabled="disabled || !canVote" @click="vote(i)">{{
        option
      }}</OrbitButton>
    </template>
    <span v-if="loaded">{{
      total ? t('poll.votes', { n: total }, total) : t('poll.noVotes')
    }}</span>
    <span v-if="pending" role="status">{{ t('poll.pending') }}</span>
    <span v-if="loadFailed">{{ t('poll.loadFailed') }}</span>
    <span v-if="failure" role="alert">{{ failure }}</span>
  </SC_Poll>
</template>
