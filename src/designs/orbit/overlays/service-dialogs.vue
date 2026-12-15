<script setup lang="ts">
import { onScopeDispose, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/blockchain'
import { dismissDialog, pendingDialogs } from './dialogs'
import Confirmation from '../actions/confirmation.vue'
const route = useRoute()
const auth = useAuthStore()
function cancelPending() {
  for (const { id, options } of pendingDialogs.value) {
    dismissDialog(id)
    options.onCancel?.()
  }
}
watch([() => route.fullPath, () => auth.accountEpoch], cancelPending, { flush: 'post' })
onScopeDispose(cancelPending)
</script>
<template>
  <Confirmation
    v-for="entry in pendingDialogs.slice(0, 1)"
    :key="entry.id"
    :question="entry.options"
    :notice="entry.kind !== 'confirm'"
    @close="dismissDialog(entry.id)"
  />
</template>
