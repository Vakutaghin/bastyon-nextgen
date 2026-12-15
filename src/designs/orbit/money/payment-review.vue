<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { formatPkoin } from '@/helpers/common/pkoin-formatter'
import type { PaymentQuote } from '@/blockchain/core/transactions/payment-review'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Transaction } from '../explorer/record.styled'
defineProps<{ quote: PaymentQuote; name?: string | null }>()
const checked = defineModel<boolean>('checked', { required: true })
const emit = defineEmits<{ resolve: [answer: boolean] }>()
const { t } = useI18n()
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="t('miniapps.paymentTitle')"
    @update:open="emit('resolve', false)"
  >
    <SC_Transaction data-testid="payment-review">
      <div class="record">
        <small>{{ t('wallet.mainWallet') }}</small>
        <code>{{ quote.sender }}</code>
        <small>{{ t(quote.kind === 'boost' ? 'boost.title' : 'donate.to') }}</small>
        <strong v-if="name">{{ name }}</strong>
        <code>{{ quote.target }}</code>
        <span v-if="quote.message">{{
          quote.kind === 'transfer'
            ? t('miniapps.paymentMessage', { message: quote.message })
            : quote.message
        }}</span>
      </div>
      <small v-if="quote.kind === 'boost'">{{ t('boost.intro') }}</small>
      <div class="row">
        <span>{{ t(quote.kind === 'boost' ? 'postCard.boostAction' : 'wallet.netAmount') }}</span
        ><b>{{ formatPkoin(quote.value, 8) }} PKOIN</b>
      </div>
      <div class="row">
        <span>{{ t('wallet.feeLabel') }}</span
        ><b>{{ formatPkoin(quote.fee, 8) }} PKOIN</b>
      </div>
      <div class="row">
        <strong>{{ t('wallet.debit') }}</strong
        ><strong>{{ formatPkoin(quote.total, 8) }} PKOIN</strong>
      </div>
      <div v-if="quote.previous" class="record">
        <span role="alert">{{ t('appMsg.broadcastStatusUnknown') }}</span>
        <code v-if="quote.previous.txid">{{ quote.previous.txid }}</code>
        <label><input v-model="checked" type="checkbox" /> {{ t('wallet.historyChecked') }}</label>
      </div>
    </SC_Transaction>
    <template #actions>
      <OrbitButton variant="ghost" @click="emit('resolve', false)">{{
        t('common.cancel')
      }}</OrbitButton>
      <OrbitButton :disabled="!!quote.previous && !checked" @click="emit('resolve', true)">{{
        t('miniapps.confirm')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
