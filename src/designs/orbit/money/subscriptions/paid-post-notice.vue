<script setup lang="ts">
import { LockKeyhole, Crown } from '@lucide/vue'
import { usePaidPostNotice } from '@/features/money/subscriptions/use-paid-post-notice'
import OrbitButton from '../../controls/orbit-button.vue'
import { SC_Locked } from './styled'
const props = defineProps<{ author: string }>()
const { t, access, relations, text, perMonth, follow, retry, openModal } = usePaidPostNotice(props)
</script>
<template>
  <SC_Locked role="note" data-testid="paid-post">
    <span><LockKeyhole :size="17" /> {{ text }}</span>
    <OrbitButton v-if="access === 'buy'" aria-haspopup="dialog" @click="openModal"
      ><Crown :size="16" />{{ t('paidSubscriptions.post.buyTitle') }} {{ perMonth }}</OrbitButton
    >
    <OrbitButton
      v-else-if="access === 'follow'"
      :busy="relations.isSubscribePending(author)"
      @click="follow"
      >{{ t('subscriptions.subscribe') }}</OrbitButton
    >
    <OrbitButton v-else-if="access === 'error'" variant="soft" @click="retry">{{
      t('paidSubscriptions.retry')
    }}</OrbitButton>
    <a v-else-if="access === 'guest'" href="/">{{ t('paidSubscriptions.post.guestAction') }}</a>
  </SC_Locked>
</template>
