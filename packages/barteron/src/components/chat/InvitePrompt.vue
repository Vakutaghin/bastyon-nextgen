<script setup lang="ts">
import { useUiStore } from '../../stores/ui'
import { useMarketI18n } from '../../i18n'
import UiDialog from '../../ui/UiDialog.vue'
import UiButton from '../../ui/UiButton.vue'
const ui = useUiStore()
const { t } = useMarketI18n()
</script>
<template>
  <UiDialog :open="true" :title="t('chat.reinvite')" @close="ui.answerInvite(false)">
    <p>{{ t('chat.askInvite') }}</p>
    <template #actions>
      <UiButton variant="neutral" @click="ui.answerInvite(false)">{{ t('chat.cancel') }}</UiButton>
      <UiButton @click="ui.answerInvite(true)">{{ t('chat.reinvite') }}</UiButton>
    </template>
  </UiDialog>
</template>
