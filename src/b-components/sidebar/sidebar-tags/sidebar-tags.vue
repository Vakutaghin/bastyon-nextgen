<template>
  <SC_Tags>
    <SC_TagsHeader @click="toggleExpanded">
      <SC_TagsTitle>{{ t('sidebar.trendingTags') }}</SC_TagsTitle>
      <SC_TagsControls>
        <SC_TagsReset :title="t('sidebar.addTags')" @click.stop="adding = true"
          ><PlusOutlined
        /></SC_TagsReset>
        <SC_TagsReset
          v-if="hasSelection"
          :title="t('sidebar.resetTags')"
          @click.stop="clearSelection"
        >
          <StopOutlined />
        </SC_TagsReset>
      </SC_TagsControls>
      <SC_TagsToggle
        v-if="showToggle"
        :aria-label="t('sidebar.trendingTags')"
        :aria-expanded="isExpanded ? 'true' : 'false'"
      >
        <CaretUpOutlined v-if="isExpanded" />
        <CaretDownOutlined v-else />
      </SC_TagsToggle>
    </SC_TagsHeader>

    <SC_TagMode v-if="hasSelection" role="group" :aria-label="t('sidebar.trendingTags')">
      <button
        v-for="all in [false, true]"
        :key="String(all)"
        type="button"
        :aria-pressed="filtersStore.matchAllTags === all"
        @click="filtersStore.setMatchAllTags(all)"
      >
        {{ t(all ? 'sidebar.allTags' : 'sidebar.anyTag') }}
      </button>
    </SC_TagMode>
    <FilterEditor v-if="adding" tags-only @close="adding = false" />
    <SC_TagsList v-if="extraTags.length">
      <SC_TagsItem
        v-for="tag in extraTags"
        :key="tag"
        selected
        :weight="2"
        type="button"
        aria-pressed="true"
        :title="tag"
        @click="selectTag(tag)"
      >
        <SC_TagsName>#{{ tag }}</SC_TagsName
        ><CloseOutlined />
      </SC_TagsItem>
    </SC_TagsList>
    <SC_TagsLoading v-if="isLoading">
      <Spin size="small">
        <template #indicator>
          <LoadingOutlined :style="ICON_PRIMARY_24" spin />
        </template>
      </Spin>
    </SC_TagsLoading>
    <SC_TagsList v-else-if="!error && weightedTags.length > 0">
      <SC_TagsItem
        v-for="tag in weightedTags"
        :key="tag.id"
        :selected="isTagSelected(tag.name)"
        :weight="tag.weight"
        type="button"
        :aria-pressed="isTagSelected(tag.name) ? 'true' : 'false'"
        @click="selectTag(tag.name)"
      >
        <SC_TagsName>#{{ tag.name }}</SC_TagsName>
        <SC_TagsCount class="ui-tags__count">{{ formatCount(tag.count) }}</SC_TagsCount>
      </SC_TagsItem>
    </SC_TagsList>
  </SC_Tags>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  PlusOutlined,
  CloseOutlined,
  CaretUpOutlined,
  CaretDownOutlined,
  StopOutlined,
  LoadingOutlined,
} from '@/components/icons'
import FilterEditor from '../sidebar-categories/filter-editor.vue'
import { useFiltersStore } from '@/stores/filters-store'
import Spin from '@/components/spin/spin.vue'
import { ICON_PRIMARY_24 } from '@/styles/icon-styles'
import {
  SC_TagMode,
  SC_Tags,
  SC_TagsHeader,
  SC_TagsControls,
  SC_TagsReset,
  SC_TagsTitle,
  SC_TagsToggle,
  SC_TagsLoading,
  SC_TagsList,
  SC_TagsItem,
  SC_TagsName,
  SC_TagsCount,
} from './styled'

import { useTrendingTags } from '@/features/feed/use-trending-tags'
import type { TagItem } from '@/features/feed/use-trending-tags'
const { t } = useI18n()
const filtersStore = useFiltersStore()
const { tagsData, isLoading, error } = useTrendingTags()
const isExpanded = ref(false)
const adding = ref(false)

const visibleTags = computed<TagItem[]>(() =>
  isExpanded.value ? tagsData.value : tagsData.value.slice(0, 7)
)

// Облако с весами: размер шрифта тега пропорционален его частоте (count).
// Нормализуем count по min/max видимых тегов в бакеты 1..5.
const weightedTags = computed<(TagItem & { weight: number })[]>(() => {
  const tags = visibleTags.value
  if (tags.length === 0) return []
  const counts = tags.map((tag) => tag.count)
  const min = Math.min(...counts)
  const max = Math.max(...counts)
  return tags.map((tag) => {
    const weight = max > min ? 1 + Math.round(((tag.count - min) / (max - min)) * 4) : 3
    return { ...tag, weight }
  })
})
const showToggle = computed<boolean>(() => tagsData.value.length > 7)
const hasSelection = computed<boolean>(() => filtersStore.selectedTags.length > 0)

const extraTags = computed(() =>
  filtersStore.selectedTags.filter(
    (tag) =>
      isLoading.value ||
      error.value ||
      !visibleTags.value.some((item) => item.name.toLowerCase() === tag.toLowerCase())
  )
)

function toggleExpanded(): void {
  isExpanded.value = !isExpanded.value
}

function selectTag(tagName: string): void {
  filtersStore.toggleTag(tagName)
}

function isTagSelected(tagName: string): boolean {
  return filtersStore.selectedTags.some((tag) => tag.toLowerCase() === tagName.toLowerCase())
}

function clearSelection(e: Event): void {
  e.stopPropagation()
  filtersStore.clearTagSelection()
}

function formatCount(count: number): string {
  if (count >= 1000) return (count / 1000).toFixed(1) + 'K'
  return String(count)
}
</script>
