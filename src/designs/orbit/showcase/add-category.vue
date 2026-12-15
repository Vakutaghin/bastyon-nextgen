<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Category } from '@/features/feed/categories-data'
import { useCategoryDraft } from '@/features/feed/use-category-draft'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import { SC_Form } from '../preview.styled'

const props = defineProps<{ categories: Category[] }>()
const emit = defineEmits<{ add: [name: string, tags: string[]] }>()
const open = defineModel<boolean>('open', { required: true })
const id = useId()
const { t } = useI18n()
const { name, text, tags, duplicate, valid } = useCategoryDraft(() => props.categories)
</script>

<template>
  <OrbitDialog v-model:open="open" :title="t('sidebar.addCategory')">
    <SC_Form :id="id" @submit.prevent="valid && emit('add', name.trim(), tags)">
      <OrbitField
        v-model="name"
        :label="t('sidebar.categoryName')"
        required
        :error="duplicate ? t('sidebar.categoryExists') : undefined"
      />
      <OrbitField
        v-model="text"
        :label="t('sidebar.categoryTags')"
        required
        :placeholder="t('sidebar.tagPlaceholder')"
        :hint="tags.length ? '#' + tags.join(' #') : t('sidebar.enterTag')"
      />
    </SC_Form>
    <template #actions>
      <OrbitButton variant="soft" @click="open = false">{{ t('common.cancel') }}</OrbitButton>
      <OrbitButton type="submit" :form="id" :disabled="!valid">{{ t('sidebar.add') }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
