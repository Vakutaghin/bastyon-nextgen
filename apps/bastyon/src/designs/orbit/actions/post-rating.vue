<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Star } from '@lucide/vue'
import { useStarRating } from '@/features/posts/rating/use-star-rating'
import type { StarRatingProps } from '@/features/posts/rating/types'
import { formatTopCount } from '@/helpers/common/top-format'
import PostScores from './post-scores.vue'
import { SC_Rating } from './styled'
const props = defineProps<StarRatingProps>()
const { t } = useI18n()
const {
  handleStarClick,
  handleStarHover,
  handleStarLeave,
  cancelHold,
  isOwnPost,
  hasVoted,
  heldValue,
  holdSeconds,
  displayRating,
  submittedValue,
  effectiveUserVote,
  optimisticAverageRating: average,
  optimisticVotersCount: count,
} = useStarRating(props)
const readonly = computed(() => props.disabled || isOwnPost.value || hasVoted.value)
const focus = ref(1)
const scores = ref(false)
function move(e: KeyboardEvent, n: number) {
  const next = (
    { ArrowRight: n === 5 ? 1 : n + 1, ArrowLeft: n === 1 ? 5 : n - 1, Home: 1, End: 5 } as Record<
      string,
      number
    >
  )[e.key]
  if (!next) return
  e.preventDefault()
  focus.value = next
  const buttons = (
    e.currentTarget as HTMLElement
  ).parentElement?.querySelectorAll<HTMLButtonElement>('.star')
  buttons?.[next - 1]?.focus()
}
</script>
<template>
  <SC_Rating role="group" :aria-label="t('a11y.ratingGroup', { avg: average.toFixed(1) })">
    <button
      v-for="n in 5"
      :key="n"
      type="button"
      class="star"
      :aria-label="t('a11y.rateStars', { n })"
      :aria-pressed="(heldValue ?? submittedValue ?? effectiveUserVote) === n"
      :title="isOwnPost ? t('postCard.ratingOwnPost') : t('a11y.rateStars', { n })"
      :tabindex="focus === n ? 0 : -1"
      :disabled="readonly"
      @keydown="move($event, n)"
      @mouseenter="handleStarHover(n)"
      @mouseleave="handleStarLeave"
      @focus="handleStarHover(n)"
      @blur="handleStarLeave"
      @click="handleStarClick(n, $event)"
    >
      <Star
        :size="readonly ? 16 : 20"
        :fill="n <= (displayRating || Math.round(average)) ? 'currentColor' : 'none'"
      />
    </button>
    <button
      v-if="heldValue !== null"
      type="button"
      class="undo"
      :title="t('postCard.ratingHoldHint')"
      data-testid="rating-undo"
      @click="cancelHold"
    >
      {{ t('postCard.ratingUndo') }} {{ holdSeconds }}
    </button>
    <button
      v-else-if="count"
      type="button"
      class="count"
      :aria-label="t('postScores.openCount', { n: count }, count)"
      @click="scores = true"
    >
      {{ formatTopCount(count) }}
    </button>
    <span v-if="heldValue !== null" role="status" class="sr-only">{{
      t('postCard.ratingHoldStatus', { n: heldValue })
    }}</span>
    <PostScores
      v-if="scores"
      :txid="shareId"
      :user-vote="effectiveUserVote || submittedValue || undefined"
      @close="scores = false"
    />
  </SC_Rating>
</template>
