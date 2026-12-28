<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from 'vue'
import { vFieldList } from '../overlays/field-list'
import { useI18n } from 'vue-i18n'
import { CircleAlert, Hash, Layers, X } from '@lucide/vue'
import {
  useTagField,
  type TagFieldProps,
  type TagFieldEvents,
} from '@/features/posts/composer/use-tag-field'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import CategoryIcon from '../categories/category-icon.vue'
import { SC_Choices } from './styled'
const props = defineProps<TagFieldProps & { warning?: string }>()
const emit = defineEmits<TagFieldEvents>()
const { t } = useI18n()
const categories = ref(false)
const anchor = useTemplateRef<HTMLElement>('tagField')
const listId = useId()
const inputId = useId()
const warningId = useId()
const {
  open,
  onInput,
  onPaste,
  onKeydown,
  onBlur,
  suggestions,
  activeIndex,
  select,
  choices,
  addCategory,
} = useTagField(props, emit)
const visible = computed(
  () => open.value && !props.full && !props.disabled && suggestions.value.length > 0
)
function choose(id: string) {
  addCategory(id)
  categories.value = false
}
</script>
<template>
  <div class="tags">
    <label v-if="warning" :id="warningId" :for="inputId" class="tag-warning" role="status">
      <CircleAlert :size="17" aria-hidden="true" />{{ warning }}
    </label>
    <div class="row">
      <OrbitButton
        v-for="tag in tags"
        :key="tag"
        variant="soft"
        :disabled="disabled"
        :aria-label="t('postComposer.removeTag', { tag })"
        @click="emit('remove', tag)"
        >#{{ tag }}<X :size="14"
      /></OrbitButton>
      <label ref="tagField"
        ><Hash :size="18" /><input
          ref="inputRef"
          :id="inputId"
          :aria-invalid="warning ? 'true' : undefined"
          :aria-describedby="warning ? warningId : undefined"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="visible"
          :aria-controls="visible ? listId : undefined"
          :aria-activedescendant="
            visible && activeIndex >= 0 ? listId + '-' + activeIndex : undefined
          "
          :value="inputValue"
          :disabled="full || disabled"
          :placeholder="full ? '' : t('postComposer.tagsPlaceholder')"
          :aria-label="t('postComposer.tagsPlaceholder')"
          @input="onInput"
          @paste="onPaste"
          @keydown="onKeydown"
          @focus="open = true"
          @click="open = true"
          @blur="onBlur"
        /><small>{{ tags.length }}/{{ max }}</small></label
      >
      <OrbitButton
        variant="ghost"
        :aria-label="t('sidebar.categoryTags')"
        :title="t('sidebar.categoryTags')"
        :disabled="disabled || full"
        @click="categories = true"
        ><Layers :size="17" />{{ t('sidebar.categories') }}</OrbitButton
      >
    </div>
    <div
      v-if="visible"
      v-field-list="{ anchor, active: activeIndex }"
      :id="listId"
      class="suggest"
      role="listbox"
      :aria-label="t('postComposer.tagsPlaceholder')"
      @mousedown.prevent
    >
      <button
        type="button"
        v-for="(s, i) in suggestions"
        :key="s"
        :data-active="activeIndex === i"
        :id="listId + '-' + i"
        role="option"
        tabindex="-1"
        :aria-selected="activeIndex === i"
        @click="select(s)"
      >
        #{{ s }}
      </button>
    </div>
    <OrbitDialog v-if="categories" v-model:open="categories" :title="t('sidebar.categoryTags')">
      <SC_Choices>
        <button
          type="button"
          v-for="choice in choices"
          :key="choice.id"
          :disabled="disabled || !choice.available"
          @click="choose(choice.id)"
        >
          <CategoryIcon :id="choice.id" /><span
            >{{ choice.label }}<small>#{{ choice.tags.join(' #') }}</small></span
          >
        </button>
      </SC_Choices>
    </OrbitDialog>
  </div>
</template>
