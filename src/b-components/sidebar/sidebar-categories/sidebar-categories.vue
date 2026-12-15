<template>
  <SC_Categories>
    <SC_CategoriesHeader @click="toggleExpanded">
      <SC_CategoriesTitle>{{ t('sidebar.categories') }}</SC_CategoriesTitle>

      <SC_CategoriesControls>
        <SC_ControlBtn :title="t('sidebar.addCategory')" @click.stop="openModal()">
          <PlusOutlined />
        </SC_ControlBtn>

        <SC_ControlBtn
          v-if="hasSelection"
          :title="t('sidebar.resetFilter')"
          @click.stop="filtersStore.clearCategorySelection()"
        >
          <StopOutlined />
        </SC_ControlBtn>
      </SC_CategoriesControls>

      <SC_CategoriesToggle
        :aria-label="t('sidebar.categories')"
        :aria-expanded="isExpanded ? 'true' : 'false'"
      >
        <CaretUpOutlined v-if="isExpanded" />
        <CaretDownOutlined v-else />
      </SC_CategoriesToggle>
    </SC_CategoriesHeader>

    <SC_CategoriesList>
      <SC_CategoryRow
        v-for="category in visibleCategories"
        :key="category.id"
        :excluded="category.excluded"
      >
        <SC_CategoriesItem
          type="button"
          :selected="category.selected"
          :aria-label="category.label"
          :title="category.label + ' · #' + category.tags.join(' #')"
          :aria-pressed="category.selected"
          @click="filtersStore.toggleCategorySelection(category.id)"
        >
          <SC_CategoriesIcon :selected="category.selected">{{ category.icon }}</SC_CategoriesIcon>
          <SC_CategoriesName :selected="category.selected">{{ category.label }}</SC_CategoriesName>
        </SC_CategoriesItem>
        <SC_ControlBtn
          v-if="category.custom"
          type="button"
          :title="t('sidebar.editCategory')"
          :aria-label="t('sidebar.editCategory') + ' ' + category.label"
          @click="openModal(category)"
        >
          <EditOutlined />
        </SC_ControlBtn>
        <SC_ControlBtn
          type="button"
          :title="category.action"
          :aria-label="category.action + ' ' + category.label"
          :aria-pressed="category.excluded"
          @click="filtersStore.toggleCategoryExclusion(category.id)"
        >
          <StopOutlined v-if="category.excluded" /><DividerIcon v-else />
        </SC_ControlBtn>
        <SC_ControlBtn
          v-if="category.custom || category.id.startsWith('temp_')"
          type="button"
          :title="t('sidebar.delete')"
          :aria-label="t('sidebar.delete') + ' ' + category.label"
          @click="removeCategory(category.id)"
        >
          <CloseOutlined />
        </SC_ControlBtn>
      </SC_CategoryRow>
    </SC_CategoriesList>

    <FilterEditor v-if="isModalVisible" :category="editing" @close="isModalVisible = false" />

    <Modal
      v-model:open="isDeleteModalVisible"
      :title="t('sidebar.deleteCategoryTitle')"
      :ok-text="t('sidebar.delete')"
      ok-type="danger"
      :cancel-text="t('sidebar.cancel')"
      :width="400"
      @ok="confirmDeleteCategory"
      @cancel="closeDeleteModal"
    >
      <SC_DeleteConfirmRow>
        <ExclamationCircleOutlined :style="ICON_WARNING_ICON_22" />
        <span>{{ t('sidebar.deleteCategoryConfirm') }}</span>
      </SC_DeleteConfirmRow>
    </Modal>
  </SC_Categories>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Modal from '@/components/modal'
import FilterEditor from './filter-editor.vue'
import type { Category } from '@/features/feed/categories-data'
import {
  CaretUpOutlined,
  CaretDownOutlined,
  StopOutlined,
  PlusOutlined,
  EditOutlined,
  DividerIcon,
  CloseOutlined,
  ExclamationCircleOutlined,
} from '@/components/icons'
import { useFiltersStore } from '@/stores/filters-store'
import { ICON_WARNING_ICON_22 } from '@/styles/icon-styles'
import {
  SC_Categories,
  SC_CategoriesHeader,
  SC_CategoriesTitle,
  SC_CategoriesToggle,
  SC_CategoriesControls,
  SC_ControlBtn,
  SC_CategoriesList,
  SC_CategoriesItem,
  SC_CategoriesIcon,
  SC_CategoriesName,
  SC_CategoryRow,
  SC_DeleteConfirmRow,
} from './styled'

const { t } = useI18n()
const filtersStore = useFiltersStore()
const isExpanded = ref(false)
const isModalVisible = ref(false)
const editing = ref<Category>()

const visibleCategories = computed(() => {
  const limit = Math.min(
    4 + filtersStore.customCategories.length + filtersStore.temporaryCategories.length,
    10
  )
  return filtersStore.allCategories
    .map((category) => {
      const excluded = filtersStore.excludedCategories.includes(category.id)
      return {
        ...category,
        excluded,
        label: category.labelKey ? t(category.labelKey) : category.name,
        selected: filtersStore.selectedCategories.includes(category.id),
        custom: category.id.startsWith('custom_'),
        action: t(excluded ? 'sidebar.restoreCategory' : 'sidebar.excludeCategory'),
      }
    })
    .filter((c, i) => isExpanded.value || i < limit || c.selected || c.excluded)
})

const hasSelection = computed(
  () => filtersStore.selectedCategories.length + filtersStore.excludedCategories.length > 0
)

function toggleExpanded(): void {
  isExpanded.value = !isExpanded.value
}

function openModal(category?: Category): void {
  editing.value = category
  isModalVisible.value = true
}

const isDeleteModalVisible = ref(false)
const categoryToDelete = ref<string | null>(null)

function closeDeleteModal(): void {
  isDeleteModalVisible.value = false
  categoryToDelete.value = null
}

function confirmDeleteCategory(): void {
  if (categoryToDelete.value) {
    filtersStore.removeCustomCategory(categoryToDelete.value)
  }
  closeDeleteModal()
}

function removeCategory(id: string): void {
  // Временные категории (temp_) удаляются молча, кастомные — с подтверждением.
  if (id.startsWith('temp_')) {
    filtersStore.removeCustomCategory(id)
    return
  }

  categoryToDelete.value = id
  isDeleteModalVisible.value = true
}

onMounted(() => {
  filtersStore.init()
})
</script>
