<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTrendingTags } from '@/features/feed/use-trending-tags'
import { useFiltersStore } from '@/stores/filters-store'
import { formatTopCount } from '@/helpers/common/top-format'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Chips } from './styled'
const { t } = useI18n()
const filters = useFiltersStore()
const { tagsData, isLoading, error, refetch } = useTrendingTags()
const available = computed(() =>
  tagsData.value.filter((tag) => !filters.selectedTags.includes(tag.name.toLowerCase()))
)
</script>
<template>
  <h3>{{ t('sidebar.trendingTags') }}</h3>
  <OrbitSkeleton v-if="isLoading" :rows="2" />
  <OrbitButton v-else-if="error" variant="soft" @click="refetch()">{{
    t('postCard.retry')
  }}</OrbitButton>
  <SC_Chips v-else-if="available.length">
    <button
      v-for="tag in available"
      :key="tag.id"
      type="button"
      @click="filters.toggleTag(tag.name)"
    >
      #{{ tag.name }} <small>{{ formatTopCount(tag.count) }}</small>
    </button>
  </SC_Chips>
  <p v-else>{{ t('search.noResults') }}</p>
</template>
