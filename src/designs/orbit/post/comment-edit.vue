<script setup lang="ts">
import { computed, onMounted, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAutoGrow } from '@/composables/use-auto-grow'
import { getCommentLengthHint } from '@/features/posts/comments/helpers'
import { useCommentActions } from './use-comment-actions'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Composer } from './composer.styled'

const { t } = useI18n()
const {
  editDelete: { editDraft, editSubmitting, editInitialDraft, requestCloseEdit, submitEdit },
} = useCommentActions()
const field = useTemplateRef<HTMLTextAreaElement>('field')
const hint = computed(() => getCommentLengthHint(editDraft.value))
const disabled = computed(
  () =>
    !editDraft.value.trim() ||
    editDraft.value.trim() === editInitialDraft.value.trim() ||
    !!hint.value?.isOver
)
useAutoGrow(() => field.value, editDraft)
onMounted(() => {
  field.value?.focus({ preventScroll: true })
  field.value?.form?.scrollIntoView({ block: 'nearest' })
})
</script>
<template>
  <SC_Composer @submit.prevent="submitEdit">
    <textarea
      ref="field"
      v-model="editDraft"
      :aria-label="t('comments.editPlaceholder')"
      :readonly="editSubmitting"
      :aria-invalid="!!hint?.isOver"
      @keydown.ctrl.enter.prevent="submitEdit"
      @keydown.meta.enter.prevent="submitEdit"
    />
    <small v-if="hint" role="status" :data-over="hint.isOver">{{ hint.text }}</small>
    <div class="tools">
      <OrbitButton variant="ghost" :disabled="editSubmitting" @click="requestCloseEdit">{{
        t('comments.cancelEdit')
      }}</OrbitButton>
      <OrbitButton type="submit" :disabled="disabled" :busy="editSubmitting">{{
        t('comments.save')
      }}</OrbitButton>
    </div>
  </SC_Composer>
</template>
