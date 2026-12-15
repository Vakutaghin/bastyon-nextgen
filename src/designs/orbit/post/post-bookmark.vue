<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Bookmark } from '@lucide/vue'
import { usePostBookmark } from '@/features/posts/card/use-post-bookmark'
import OrbitButton from '../controls/orbit-button.vue'
const props = defineProps<{ id: string }>()
const { t } = useI18n()
const { isBookmarked, toggleBookmark, full } = usePostBookmark(() => props.id)
const label = computed(() =>
  t(isBookmarked.value ? 'postCard.removeFromFavorites' : 'postCard.addToFavorites')
)
</script>
<template>
  <OrbitButton
    variant="ghost"
    :icon-label="label"
    :title="label"
    :aria-pressed="isBookmarked"
    data-testid="post-bookmark"
    @click="toggleBookmark"
    ><Bookmark :size="20" :fill="isBookmarked ? 'currentColor' : 'none'"
  /></OrbitButton>
  <small v-if="full" role="alert">{{ t('library.full') }}</small>
</template>
