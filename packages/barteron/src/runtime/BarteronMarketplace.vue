<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useSessionStore } from '../stores/session'
import { useUiStore } from '../stores/ui'
import UiToastHost from '../ui/UiToastHost.vue'
const AutorenewPrompt = defineAsyncComponent(() => import('../components/item/AutorenewPrompt.vue'))
const DirectInbox = defineAsyncComponent(() => import('../components/chat/DirectInbox.vue'))
const PaymentPrompt = defineAsyncComponent(() => import('../components/deal/PaymentPrompt.vue'))
const InvitePrompt = defineAsyncComponent(() => import('../components/chat/InvitePrompt.vue'))
const AppDialogs = defineAsyncComponent(() => import('../components/system/AppDialogs.vue'))
const session = useSessionStore()
const ui = useUiStore()
function closeChats() {
  ui.inbox = null
  ui.answerInvite(false)
  session.sdk?.dealWallet?.answer(false)
}
watch(() => session.address, closeChats, { flush: 'sync' })
onBeforeUnmount(closeChats)
const route = useRoute()
watch(
  () => route.fullPath,
  () => session.sdk?.dealWallet?.answer(false),
  { flush: 'sync' }
)
const showRenewals = computed(
  () => session.account === 'signed-in' && !route.path.startsWith('/dev')
)
</script>
<template>
  <RouterView />
  <AutorenewPrompt v-if="showRenewals" />
  <AppDialogs v-if="ui.dialog" />
  <DirectInbox v-if="session.sdk?.inbox && ui.inbox !== null && session.address" />
  <PaymentPrompt
    v-if="session.sdk?.dealWallet?.quote"
    :quote="session.sdk.dealWallet.quote"
    @answer="session.sdk.dealWallet.answer($event)"
  />
  <InvitePrompt v-if="ui.invite" />
  <slot />
  <UiToastHost />
</template>
