<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Category } from '@/features/feed/categories-data'
import { useFilterEditor } from '@/features/feed/use-filter-editor'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import { SC_Form } from './styled'
const props = defineProps<{ category?: Category; tagsOnly?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const id = useId()
const { name, text, tags, duplicate, valid, submit } = useFilterEditor(props, () => emit('close'))
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="
      t(tagsOnly ? 'sidebar.addTags' : category ? 'sidebar.editCategory' : 'sidebar.addCategory')
    "
    @update:open="emit('close')"
  >
    <SC_Form :id="id" @submit.prevent="submit">
      <OrbitField
        v-if="!tagsOnly"
        v-model="name"
        :label="t('sidebar.categoryName')"
        required
        :error="duplicate ? t('sidebar.categoryExists') : undefined"
      />
      <OrbitField
        v-model="text"
        :label="t('sidebar.enterTag')"
        required
        :placeholder="t('sidebar.tagPlaceholder')"
        :hint="tags.length ? '#' + tags.join(' #') : undefined"
      />
    </SC_Form>
    <template #actions>
      <OrbitButton variant="soft" @click="emit('close')">{{ t('sidebar.cancel') }}</OrbitButton>
      <OrbitButton type="submit" :form="id" :disabled="!valid">{{
        t(category ? 'sidebar.saveCategory' : 'sidebar.add')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
