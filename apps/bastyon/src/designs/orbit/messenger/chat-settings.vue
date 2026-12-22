<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import ChatPreferences from './chat-preferences.vue'
defineProps<{ initial: string }>()
defineEmits<{ close: [] }>()
const { t } = useI18n()
</script>
<template>
  <OrbitDialog :open="true" :title="t('messenger.chatSettings')" @update:open="$emit('close')">
    <ChatPreferences :initial="initial" />
  </OrbitDialog>
</template>
