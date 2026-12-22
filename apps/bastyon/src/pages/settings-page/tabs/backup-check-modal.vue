<template>
  <!-- Проверка бэкапа (VP-7): три слова из 12 или хвост приватного ключа. -->
  <Modal
    :open="open"
    :title="t('vault.backupCheckTitle')"
    :confirm-loading="loading"
    :ok-text="t('vault.backupCheckSubmit')"
    :cancel-text="t('vault.cancel')"
    :ok-button-props="{ disabled: !canSubmit || loading }"
    :destroy-on-close="true"
    @ok="onSubmit"
    @cancel="onCancel"
  >
    <SC_SecurityForm>
      <SC_SecurityDesc>
        {{
          kind === 'words'
            ? t('vault.backupCheckWordsHint')
            : t('vault.backupCheckKeyHint', { n: keyTailChars })
        }}
      </SC_SecurityDesc>

      <template v-if="kind === 'words'">
        <Input
          v-for="(pos, i) in positions"
          :key="pos"
          v-model:value="answers[i]"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :placeholder="t('vault.backupWordN', { n: pos })"
          @press-enter="onSubmit"
        />
      </template>
      <Input
        v-else
        v-model:value="answers[0]"
        autocomplete="off"
        spellcheck="false"
        :placeholder="t('vault.backupKeyTail', { n: keyTailChars })"
        @press-enter="onSubmit"
      />

      <SC_SecurityFieldError v-if="error">{{ error }}</SC_SecurityFieldError>
    </SC_SecurityForm>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Input from '@/components/input'
import { SC_SecurityForm, SC_SecurityDesc, SC_SecurityFieldError } from './security-section.styled'
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ (e: 'verified'): void; (e: 'cancel'): void }>()
import { useBackupCheckModal } from '@/features/settings/use-backup-check-modal'
const { t, kind, positions, answers, loading, error, canSubmit, keyTailChars, onSubmit, onCancel } =
  useBackupCheckModal(props, emit)
</script>
