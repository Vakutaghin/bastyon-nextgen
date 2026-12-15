<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import { PRESETS, useBoost } from '@/features/posts/use-boost'
import { formatPkoinAmount } from '@/helpers/common/pkoin-formatter'
import { BOOST_TOP_POSTS } from '@/helpers/content/boost'
import PaymentReview from '../money/payment-review.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Actions } from './styled'
const { t } = useI18n()
const {
  amount,
  quote,
  checked,
  resolve,
  paymentError,
  balanceFailed,
  reloadBalance,
  sending,
  formattedBalance,
  balance,
  standingsLoading,
  preview,
  languageName,
  minLabel,
  numericAmount,
  insufficient,
  validationError,
  canSend,
  currentBoost,
  forecast,
  fullAmount,
  formatPercent,
  handleCancel,
  onSend,
} = useBoost(undefined, true)
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="t('boost.title')"
    :persistent="sending"
    @update:open="handleCancel"
  >
    <SC_Actions>
      <strong v-if="preview">{{ preview }}</strong>
      <small
        >{{ t('boost.intro') }}
        <TopicLink topic="boost">{{ t('boost.howItWorks') }}</TopicLink></small
      >
      <small v-if="currentBoost > 0">{{
        t('boost.current', { amount: formatPkoinAmount(currentBoost) })
      }}</small>
      <div class="presets">
        <OrbitButton
          v-for="preset in PRESETS"
          :key="preset"
          :variant="numericAmount === preset ? 'primary' : 'soft'"
          :disabled="sending"
          @click="amount = String(preset)"
          >{{ preset }}</OrbitButton
        >
      </div>
      <input
        type="text"
        inputmode="decimal"
        :value="amount"
        :disabled="sending"
        :placeholder="t('boost.amountPlaceholder', { min: minLabel })"
        :aria-label="t('boost.amountPlaceholder', { min: minLabel })"
        @input="amount = ($event.target as HTMLInputElement).value.replace(',', '.')"
      />
      <small v-if="balance !== null">{{
        t('boost.available', { amount: formattedBalance })
      }}</small>
      <template v-else-if="balanceFailed"
        ><small role="alert">{{ t('wallet.errorLoadBalances') }}</small>
        <OrbitButton variant="soft" :disabled="sending" @click="reloadBalance">{{
          t('profile.searchRetry')
        }}</OrbitButton></template
      >
      <small v-else role="status">{{ t('wallet.loading') }}</small>
      <p v-if="paymentError" role="alert">{{ paymentError }}</p>
      <p v-if="validationError" role="alert">
        {{ validationError }}
        <TopicLink v-if="insufficient" topic="how-to-buy-pkoin">{{
          t('boost.howToBuy')
        }}</TopicLink>
      </p>
      <div aria-live="polite">
        <template v-if="forecast !== null">
          <p>
            {{
              t('boost.probability', {
                top: BOOST_TOP_POSTS,
                language: languageName,
                percent: formatPercent(forecast),
              })
            }}
          </p>
          <OrbitButton
            v-if="fullAmount && forecast < 1"
            variant="soft"
            :disabled="sending"
            @click="amount = String(fullAmount)"
            >{{ t('boost.forFull', { amount: formatPkoinAmount(fullAmount) }) }}</OrbitButton
          >
        </template>
        <small v-else>{{
          t(standingsLoading ? 'boost.probabilityLoading' : 'boost.probabilityUnknown')
        }}</small>
      </div>
    </SC_Actions>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="sending" @click="handleCancel">{{
        t('boost.cancel')
      }}</OrbitButton>
      <OrbitButton :busy="sending" :disabled="!canSend" @click="onSend"
        >{{ t('boost.send') }} {{ canSend ? amount + ' PKOIN' : '' }}</OrbitButton
      >
    </template>
  </OrbitDialog>
  <PaymentReview v-if="quote" :quote="quote" v-model:checked="checked" @resolve="resolve" />
</template>
