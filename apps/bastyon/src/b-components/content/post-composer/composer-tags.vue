<template>
  <SC_TagsField>
    <SC_TagsRow :class="{ disabled }" @click="focusInput">
      <SC_TagChip v-for="tag in tags" :key="tag">
        #{{ tag }}
        <SC_TagRemove
          type="button"
          :aria-label="t('postComposer.removeTag', { tag })"
          :disabled="disabled"
          @click.stop="emit('remove', tag)"
        >
          ×
        </SC_TagRemove>
      </SC_TagChip>
      <SC_TagInput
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
      />
      <UiSelect
        :aria-label="t('sidebar.categoryTags')"
        :disabled="disabled || full"
        @click.stop
        class="category-picker"
        size="middle"
        :placeholder="t('sidebar.categoryTags')"
        :dropdown-match-select-width="false"
        @change="addCategory(String($event))"
        :options="
          choices.map((choice) => ({
            value: choice.id,
            label: choice.label + ' (#' + choice.tags.join(' #') + ')',
            disabled: !choice.available,
          }))
        "
      />
      <SC_TagCount v-if="tags.length">{{ tags.length }}/{{ max }}</SC_TagCount>
    </SC_TagsRow>

    <SC_Dropdown v-if="open && !full && suggestions.length" v-anchored="FIELD_LIST">
      <SC_Suggestion
        v-for="(s, i) in suggestions"
        :key="s"
        :active="i === activeIndex"
        @mousedown.prevent="select(s)"
      >
        #{{ s }}
      </SC_Suggestion>
    </SC_Dropdown>
  </SC_TagsField>
</template>

<script setup lang="ts">
import UiSelect from '@/ui/select'
import { useI18n } from 'vue-i18n'
import { FIELD_LIST, vAnchored } from '@/components/ui-core/anchored'
import {
  SC_Dropdown,
  SC_Suggestion,
  SC_TagChip,
  SC_TagCount,
  SC_TagInput,
  SC_TagRemove,
  SC_TagsField,
  SC_TagsRow,
} from './composer-tags.styled'
import {
  useTagField,
  type TagFieldProps,
  type TagFieldEvents,
} from '@/features/posts/composer/use-tag-field'

const props = defineProps<TagFieldProps>()
const emit = defineEmits<TagFieldEvents>()
const { t } = useI18n()
const {
  focusInput,
  onInput,
  onPaste,
  onKeydown,
  open,
  onBlur,
  choices,
  addCategory,
  suggestions,
  activeIndex,
  select,
} = useTagField(props, emit)
</script>
