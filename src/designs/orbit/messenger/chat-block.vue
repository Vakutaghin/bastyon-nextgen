<script setup lang="ts">
import { toRef, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useChatBlockDialog } from '@/features/messenger/list/use-chat-block-dialog'
import { useMessengerStore } from '@/features/messenger/store'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Block } from './rows.styled'

const props = defineProps<{ roomId: string }>()
const { t } = useI18n()
const { deleteDialog } = useMessengerStore()
const { target, open, saving, remove, scope, address, accountBlocked, undo, pending, show, apply } =
  useChatBlockDialog(toRef(props, 'roomId'), deleteDialog)
const emit = defineEmits<{ close: [] }>()
onMounted(() => {
  show()
  if (!open.value) emit('close')
})
watch(open, (visible) => {
  if (!visible) emit('close')
})
</script>
<template>
  <OrbitDialog v-model:open="open" :title="t('messenger.blockSettings')" :persistent="saving">
    <SC_Block>
      <label
        ><input v-model="scope" type="radio" value="chat" :disabled="saving || accountBlocked" />{{
          t('messenger.blockChatsOnly')
        }}</label
      >
      <label v-if="address"
        ><input v-model="scope" type="radio" value="account" :disabled="saving" />{{
          t('messenger.blockChatsAndAccount')
        }}</label
      >
      <p v-if="scope === 'account'">
        {{ t(undo ? 'commentsMsg.unblockConfirmContent' : 'messenger.publicBlockHint') }}
      </p>
      <label v-if="!undo"
        ><input v-model="remove" type="checkbox" :disabled="saving" />{{
          t('messenger.removeOwnDialog')
        }}</label
      >
    </SC_Block>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="saving" @click="emit('close')">{{
        t('messenger.cancel')
      }}</OrbitButton>
      <OrbitButton
        :variant="undo ? 'primary' : 'danger'"
        :busy="saving"
        :disabled="pending || !target"
        @click="apply"
        >{{ t(undo ? 'messenger.unblockUser' : 'messenger.blockUser') }}</OrbitButton
      >
    </template>
  </OrbitDialog>
</template>
