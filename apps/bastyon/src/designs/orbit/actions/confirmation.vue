<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import type { DialogOptions } from '@/services/dialog-types'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
const props = defineProps<{ question: DialogOptions; notice?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const busy = ref(false)
const { t } = useI18n()
const content = () =>
  typeof props.question.content === 'function' ? props.question.content() : props.question.content
const heading = () =>
  typeof props.question.title === 'function' ? props.question.title() : props.question.title
async function accept() {
  if (busy.value || props.question.okButtonProps?.disabled) return
  busy.value = true
  try {
    await props.question.onOk?.()
    emit('close')
  } catch {
    busy.value = false
  }
}
function cancel() {
  if (busy.value) return
  props.question.onCancel?.()
  emit('close')
}
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="typeof question.title === 'string' ? question.title : ''"
    :persistent="busy"
    @update:open="cancel"
  >
    <h3 v-if="question.title && typeof question.title !== 'string'"><component :is="heading" /></h3>
    <div v-if="question.content"><component :is="content" /></div>
    <template #actions>
      <OrbitButton v-if="!notice" variant="ghost" :disabled="busy" @click="cancel">{{
        question.cancelText || t('common.cancel')
      }}</OrbitButton>
      <OrbitButton
        :variant="
          question.danger || question.okButtonProps?.danger || question.okType === 'danger'
            ? 'danger'
            : 'primary'
        "
        :busy="busy"
        :disabled="question.okButtonProps?.disabled"
        @click="accept"
        >{{ question.okText || t(notice ? 'common.close' : 'miniapps.confirm') }}</OrbitButton
      >
    </template>
  </OrbitDialog>
</template>
