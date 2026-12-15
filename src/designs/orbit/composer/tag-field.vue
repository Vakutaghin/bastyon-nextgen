<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Hash, Layers, X } from '@lucide/vue'
import {
  useTagField,
  type TagFieldProps,
  type TagFieldEvents,
} from '@/features/posts/composer/use-tag-field'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import CategoryIcon from '../categories/category-icon.vue'
import { SC_Choices } from './styled'
const props = defineProps<TagFieldProps>()
const emit = defineEmits<TagFieldEvents>()
const { t } = useI18n()
const categories = ref(false)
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
function choose(id: string) {
  addCategory(id)
  categories.value = false
}
</script>
<template>
  <div class="tags">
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
      <label
        ><Hash :size="18" /><input
          ref="inputRef"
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
    <div class="suggest" v-if="open && !full && suggestions.length">
      <button
        type="button"
        v-for="(s, i) in suggestions"
        :key="s"
        :data-active="activeIndex === i"
        @mousedown.prevent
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
