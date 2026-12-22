<template>
  <Modal
    :open="true"
    :width="420"
    :title="
      t(tagsOnly ? 'sidebar.addTags' : category ? 'sidebar.editCategory' : 'sidebar.addCategory')
    "
    :ok-text="t(category ? 'sidebar.saveCategory' : 'sidebar.add')"
    :cancel-text="t('sidebar.cancel')"
    :ok-button-props="{ disabled: !valid }"
    @ok="submit"
    @cancel="emit('close')"
  >
    <SC_Fields>
      <label v-if="!tagsOnly">
        {{ t('sidebar.categoryName') }}
        <Input
          v-model:value="name"
          :aria-label="t('sidebar.categoryName')"
          allow-clear
          @press-enter="submit"
        />
        <small v-if="duplicate" role="alert">{{ t('sidebar.categoryExists') }}</small>
      </label>
      <label>
        {{ t('sidebar.enterTag') }}
        <Input
          v-model:value="text"
          :placeholder="t('sidebar.tagPlaceholder')"
          :aria-label="t('sidebar.enterTag')"
          allow-clear
          @press-enter="submit"
        />
      </label>
      <small v-if="tags.length">#{{ tags.join(' #') }}</small>
    </SC_Fields>
  </Modal>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Modal from '@/components/modal'
import Input from '@/components/input'
import type { Category } from '@/features/feed/categories-data'
import { useFilterEditor } from '@/features/feed/use-filter-editor'
import { SC_Fields } from './styled'

const props = defineProps<{ category?: Category; tagsOnly?: boolean }>()
const emit = defineEmits<{ (e: 'close'): void }>()
const { t } = useI18n()
const { name, text, tags, duplicate, valid, submit } = useFilterEditor(props, () => emit('close'))
</script>
