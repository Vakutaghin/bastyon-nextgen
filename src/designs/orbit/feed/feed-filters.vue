<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Ban, Pencil, Plus, RotateCcw, Trash2, X } from '@lucide/vue'
import type { SidebarBlockId } from '@/stores/header-layout'
import type { Category } from '@/features/feed/categories-data'
import { useFiltersStore } from '@/stores/filters-store'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSwitch from '../controls/orbit-switch.vue'
import CategoryIcon from '../categories/category-icon.vue'
import FilterEditor from './filter-editor.vue'
import FeedSettings from './feed-settings.vue'
import TrendingTags from './trending-tags.vue'
import { SC_Category, SC_Chips, SC_Row } from './styled'

const props = defineProps<{ section: SidebarBlockId }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const filters = useFiltersStore()
const editing = ref<{ category?: Category; tagsOnly?: boolean }>()
const deleting = ref<Category>()
const categories = computed(() =>
  filters.allCategories.map((category) => {
    const excluded = filters.excludedCategories.includes(category.id)
    return {
      category,
      excluded,
      selected: filters.selectedCategories.includes(category.id),
      label: category.labelKey ? t(category.labelKey) : (category.name ?? ''),
      custom: category.id.startsWith('custom_'),
      temporary: category.id.startsWith('temp_'),
      action: t(excluded ? 'sidebar.restoreCategory' : 'sidebar.excludeCategory'),
    }
  })
)
const title = computed(() =>
  t(
    {
      categories: 'sidebar.categories',
      tags: 'search.tabTags',
      feedSettings: 'settings.layout.blockFeedSettings',
    }[props.section]
  )
)
function remove() {
  if (deleting.value) filters.removeCustomCategory(deleting.value.id)
  deleting.value = undefined
}
</script>
<template>
  <OrbitDialog :open="true" :title="title" @update:open="emit('close')">
    <template v-if="section === 'categories'">
      <SC_Category
        v-for="{ category, selected, excluded, label, action, custom, temporary } in categories"
        :key="category.id"
        :data-excluded="excluded"
      >
        <OrbitSwitch
          :model-value="selected"
          :label="label"
          :description="'#' + category.tags.join(' #')"
          @update:model-value="filters.toggleCategorySelection(category.id)"
        >
          <template #icon><CategoryIcon :id="category.id" /></template>
        </OrbitSwitch>
        <SC_Row>
          <OrbitButton
            v-if="custom"
            variant="ghost"
            :icon-label="t('sidebar.editCategory') + ' ' + label"
            :title="t('sidebar.editCategory')"
            @click="editing = { category }"
            ><Pencil :size="17"
          /></OrbitButton>
          <OrbitButton
            v-if="custom || temporary"
            variant="ghost"
            :icon-label="t('sidebar.delete') + ' ' + label"
            :title="t('sidebar.delete')"
            @click="temporary ? filters.removeCustomCategory(category.id) : (deleting = category)"
            ><Trash2 :size="17"
          /></OrbitButton>
          <OrbitButton
            :aria-pressed="excluded"
            variant="ghost"
            :icon-label="action + ' ' + label"
            :title="action"
            @click="filters.toggleCategoryExclusion(category.id)"
            ><Ban :size="18"
          /></OrbitButton>
        </SC_Row>
      </SC_Category>
    </template>
    <template v-else-if="section === 'tags'">
      <SC_Chips role="group" :aria-label="title">
        <button
          v-for="all in [false, true]"
          :key="String(all)"
          type="button"
          :aria-pressed="filters.matchAllTags === all"
          @click="filters.setMatchAllTags(all)"
        >
          {{ t(all ? 'sidebar.allTags' : 'sidebar.anyTag') }}
        </button>
      </SC_Chips>
      <SC_Chips v-if="filters.selectedTags.length">
        <button
          v-for="tag in filters.selectedTags"
          :key="tag"
          type="button"
          @click="filters.toggleTag(tag)"
        >
          #{{ tag }}<X :size="15" />
        </button>
      </SC_Chips>
      <TrendingTags />
    </template>
    <FeedSettings v-else />
    <template v-if="section !== 'feedSettings'" #actions>
      <OrbitButton
        v-if="
          section === 'tags'
            ? filters.selectedTags.length
            : filters.selectedCategories.length || filters.excludedCategories.length
        "
        variant="ghost"
        :icon-label="t(section === 'tags' ? 'sidebar.resetTags' : 'sidebar.resetFilter')"
        :title="t(section === 'tags' ? 'sidebar.resetTags' : 'sidebar.resetFilter')"
        @click="section === 'tags' ? filters.clearTagSelection() : filters.clearCategorySelection()"
        ><RotateCcw :size="18"
      /></OrbitButton>
      <OrbitButton @click="editing = { tagsOnly: section === 'tags' }"
        ><Plus :size="18" />{{
          t(section === 'tags' ? 'sidebar.addTags' : 'sidebar.addCategory')
        }}</OrbitButton
      >
    </template>
  </OrbitDialog>
  <FilterEditor v-if="editing" v-bind="editing" @close="editing = undefined" />
  <OrbitDialog
    v-if="deleting"
    :open="true"
    :title="t('sidebar.deleteCategoryTitle')"
    @update:open="deleting = undefined"
  >
    <strong>{{ deleting.name }}</strong>
    <p>{{ t('sidebar.deleteCategoryConfirm') }}</p>
    <template #actions>
      <OrbitButton variant="soft" @click="deleting = undefined">{{
        t('sidebar.cancel')
      }}</OrbitButton>
      <OrbitButton variant="danger" @click="remove">{{ t('sidebar.delete') }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
