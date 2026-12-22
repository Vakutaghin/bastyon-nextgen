<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import { Copy } from '@lucide/vue'
import { donationCurrencyLabel } from '@/helpers/profile/donation-addresses'
import { useDonation, PRESETS } from '@/features/posts/use-donation'
import PaymentReview from '../money/payment-review.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Actions } from './styled'
const { t } = useI18n()
const {
  donateStore,
  quote,
  checked,
  resolve,
  paymentError,
  balanceFailed,
  reloadBalance,
  sending,
  recipientLabel,
  amount,
  balance,
  formattedBalance,
  validationError,
  otherWallets,
  copyWallet,
  handleCancel,
  onSend,
  canSend,
} = useDonation(undefined, true)
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="t('donate.title')"
    :persistent="sending"
    @update:open="handleCancel"
  >
    <template #context><TopicLink topic="tips" /></template>
    <SC_Actions>
      <strong>{{ t('donate.to') }} {{ recipientLabel }}</strong
      ><small>{{ donateStore.address }}</small>
      <div class="presets">
        <OrbitButton
          v-for="preset in PRESETS"
          :key="preset"
          :variant="Number(amount) === preset ? 'primary' : 'soft'"
          :disabled="sending"
          @click="amount = String(preset)"
          >{{ preset }}</OrbitButton
        >
      </div>
      <input
        type="text"
        inputmode="decimal"
        :value="amount"
        :placeholder="t('donate.amountPlaceholder')"
        :aria-label="t('donate.amountPlaceholder')"
        :disabled="sending"
        @input="amount = ($event.target as HTMLInputElement).value.replace(',', '.')"
      />
      <small v-if="balance !== null">{{
        t('donate.available', { amount: formattedBalance })
      }}</small>
      <template v-else-if="balanceFailed"
        ><small role="alert">{{ t('wallet.errorLoadBalances') }}</small>
        <OrbitButton variant="soft" :disabled="sending" @click="reloadBalance">{{
          t('profile.searchRetry')
        }}</OrbitButton></template
      >
      <small v-else role="status">{{ t('wallet.loading') }}</small>
      <p v-if="paymentError" role="alert">{{ paymentError }}</p>
      <p role="alert" v-if="validationError">{{ validationError }}</p>
      <strong v-if="otherWallets.length">{{ t('donate.otherWallets') }}</strong>
      <OrbitButton
        v-for="wallet in otherWallets"
        :key="wallet.currency + wallet.address"
        variant="soft"
        class="wallet"
        :disabled="sending"
        :title="t('donate.copyAddress')"
        @click="copyWallet(wallet.address)"
        ><span
          >{{ donationCurrencyLabel(wallet.currency) }}<code>{{ wallet.address }}</code></span
        ><Copy :size="17"
      /></OrbitButton>
    </SC_Actions>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="sending" @click="handleCancel">{{
        t('donate.cancel')
      }}</OrbitButton>
      <OrbitButton :busy="sending" :disabled="!canSend" @click="onSend"
        >{{ t('donate.send') }} {{ canSend ? amount + ' PKOIN' : '' }}</OrbitButton
      >
    </template>
  </OrbitDialog>
  <PaymentReview
    v-if="quote"
    :quote="quote"
    :name="recipientLabel"
    v-model:checked="checked"
    @resolve="resolve"
  />
</template>
