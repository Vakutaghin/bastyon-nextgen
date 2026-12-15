<script setup lang="ts">
import { useBackupCheckModal } from '@/features/settings/use-backup-check-modal'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Form } from './styled'
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ verified: []; cancel: [] }>()
const { t, kind, positions, answers, loading, error, canSubmit, keyTailChars, onSubmit, onCancel } =
  useBackupCheckModal(props, emit)
</script>
<template>
  <OrbitDialog
    placement="form"
    :open="open"
    :title="t('vault.backupCheckTitle')"
    @update:open="onCancel"
  >
    <SC_Form>
      <p v-if="answers.length">
        {{
          kind === 'words'
            ? t('vault.backupCheckWordsHint')
            : t('vault.backupCheckKeyHint', { n: keyTailChars })
        }}
      </p>
      <label v-for="(_, i) in answers" :key="i"
        >{{
          kind === 'words'
            ? t('vault.backupWordN', { n: positions[i] })
            : t('vault.backupKeyTail', { n: keyTailChars })
        }}
        <input
          v-model="answers[i]"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          @keydown.enter.prevent="onSubmit"
      /></label>
      <p role="alert" v-if="error">{{ error }}</p>
    </SC_Form>
    <template #actions>
      <OrbitButton variant="ghost" @click="onCancel">{{ t('vault.cancel') }}</OrbitButton>
      <OrbitButton :busy="loading" :disabled="!canSubmit" @click="onSubmit">{{
        t('vault.backupCheckSubmit')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
