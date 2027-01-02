<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Star } from '@lucide/vue'
import { useStarRating } from '@/features/posts/rating/use-star-rating'
import type { StarRatingProps } from '@/features/posts/rating/types'
import { formatRating, formatTopCount } from '@/helpers/common/top-format'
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
  hoveredStar,
  submittedValue,
  effectiveUserVote,
  optimisticAverageRating: average,
  optimisticVotersCount: count,
} = useStarRating(props)
const readonly = computed(() => props.disabled || isOwnPost.value || hasVoted.value)
const vote = computed(() =>
  props.disabled || isOwnPost.value
    ? 0
    : (heldValue.value ?? submittedValue.value ?? effectiveUserVote.value ?? 0)
)
const mean = computed(() => formatRating(average.value))
const meanLabel = computed(() => t('a11y.averageRating', { avg: mean.value }))
const voteLabel = computed(() => (vote.value ? t('a11y.myRating', { n: vote.value }) : ''))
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
  <SC_Rating role="group" :aria-label="[voteLabel, meanLabel].filter(Boolean).join('. ')">
    <button
      v-for="n in 5"
      :key="n"
      type="button"
      class="star"
      :aria-label="t('a11y.rateStars', { n })"
      :aria-pressed="vote === n"
      :title="isOwnPost ? t('postCard.ratingOwnPost') : voteLabel || t('a11y.rateStars', { n })"
      :class="{ preview: !vote && !readonly && n <= (hoveredStar ?? 0) }"
      :tabindex="focus === n ? 0 : -1"
      :disabled="readonly"
      @keydown="move($event, n)"
      @mouseenter="handleStarHover(n)"
      @mouseleave="handleStarLeave"
      @focus="handleStarHover(n)"
      @blur="handleStarLeave"
      @click="handleStarClick(n, $event)"
    >
      <Star :size="readonly ? 16 : 20" :fill="n <= vote ? 'currentColor' : 'none'" />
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
      :title="meanLabel"
      :aria-label="t('postScores.openCount', { n: count }, count)"
      @click="scores = true"
    >
      <span class="average">{{ mean }}</span>
      <span>({{ formatTopCount(count) }})</span>
    </button>
    <span v-if="heldValue !== null" role="status" class="sr-only">{{
      t('postCard.ratingHoldStatus', { n: heldValue })
    }}</span>
    <PostScores
      v-if="scores"
      :txid="shareId"
      :user-vote="vote || undefined"
      @close="scores = false"
    />
  </SC_Rating>
</template>
