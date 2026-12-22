<script setup lang="ts">
import TopicLink from '../../help/topic-link.vue'
import { CircleHelp } from '@lucide/vue'
import { usePaidSubscriptionModal } from '@/features/money/subscriptions/use-paid-subscription-modal'
import { SATOSHI } from '@/helpers/paid-subscription/plans'
import { formatPkoin, formatTermDate } from '@/helpers/paid-subscription/format'
import OrbitButton from '../../controls/orbit-button.vue'
import OrbitDialog from '../../overlays/orbit-dialog.vue'
import PaymentReview from '../payment-review.vue'
import PaidAvatar from './paid-avatar.vue'
import { SC_Offer } from './styled'
const {
  t,
  name,
  avatar,
  price,
  status,
  following,
  purchaseSupported,
  failed,
  paying,
  selectedPlan,
  selectedOffer,
  confirmed,
  balance,
  insufficient,
  reload,
  close,
  onPay,
  SAVINGS,
  quote,
  resolve,
  checked,
  paymentError,
  balanceFailed,
  loadBalance,
} = usePaidSubscriptionModal(true)
</script>
<template>
  <OrbitDialog
    placement="editor"
    :open="true"
    :persistent="paying"
    :title="t('paidSubscriptions.modal.title')"
    @update:open="close"
  >
    <SC_Offer data-testid="subscription-offers">
      <div class="author">
        <PaidAvatar :name="name" :avatar="avatar" />
        <div>
          <b>{{ name }}</b>
          <small v-if="price && price > 0">{{
            t('paidSubscriptions.perMonth', { price: formatPkoin(price * SATOSHI) })
          }}</small>
        </div>
        <TopicLink topic="paid-subscriptions" :aria-label="t('sidebarData.tabs.help')"
          ><CircleHelp :size="18"
        /></TopicLink>
      </div>
      <template v-if="!status">
        <template v-if="failed"
          ><p role="alert">{{ t('paidSubscriptions.modal.error') }}</p>
          <OrbitButton variant="soft" @click="reload">{{
            t('paidSubscriptions.retry')
          }}</OrbitButton></template
        >
        <small v-else role="status">{{ t('paidSubscriptions.modal.loading') }}</small>
      </template>
      <p v-else-if="status.kind === 'unavailable' || status.kind === 'open'">
        {{ t('paidSubscriptions.modal.' + status.kind) }}
      </p>
      <template v-else>
        <strong v-if="status.kind === 'active'" role="status">{{
          t('paidSubscriptions.modal.activeUntil', { date: formatTermDate(status.until) })
        }}</strong>
        <template v-else>
          <p v-if="status.endedAt">
            {{ t('paidSubscriptions.modal.endedAt', { date: formatTermDate(status.endedAt) }) }}
          </p>
          <p>{{ t('paidSubscriptions.modal.lead') }}</p>
        </template>
        <p v-if="!purchaseSupported">{{ t('paidSubscriptions.modal.unsupported') }}</p>
        <p v-else-if="!status.offers.length">{{ t('paidSubscriptions.modal.nothingToPay') }}</p>
        <template v-else>
          <fieldset :disabled="paying">
            <legend>{{ t('paidSubscriptions.modal.choose') }}</legend>
            <label
              v-for="offer in status.offers"
              :key="offer.plan"
              :class="{ selected: selectedPlan === offer.plan }"
            >
              <input type="radio" name="plan" :value="offer.plan" v-model="selectedPlan" />
              <span
                ><b>{{ t('paidSubscriptions.plans.' + offer.plan) }}</b>
                <small>{{
                  t('paidSubscriptions.modal.until', { date: formatTermDate(offer.until) })
                }}</small></span
              >
              <strong
                >{{ formatPkoin(offer.amount) }} PKOIN
                <small v-if="offer.topUp">{{
                  t('paidSubscriptions.modal.topUp', { cost: formatPkoin(offer.cost) })
                }}</small>
                <small v-else-if="SAVINGS[offer.plan]">{{
                  t('paidSubscriptions.modal.saving', { percent: SAVINGS[offer.plan] })
                }}</small></strong
              >
            </label>
          </fieldset>
          <p v-if="!following">{{ t('paidSubscriptions.modal.willSubscribe') }}</p>
          <small v-if="insufficient" role="alert">{{
            t('paidSubscriptions.modal.insufficient')
          }}</small>
          <small v-else-if="balance !== null">{{
            t('paidSubscriptions.modal.balance', { amount: formatPkoin(balance) })
          }}</small>
          <template v-else-if="balanceFailed">
            <small role="alert">{{ t('wallet.errorLoadBalances') }}</small>
            <OrbitButton variant="soft" :disabled="paying" @click="loadBalance">{{
              t('paidSubscriptions.retry')
            }}</OrbitButton>
          </template>
          <label v-if="selectedOffer">
            <input type="checkbox" v-model="confirmed" :disabled="paying" />
            {{
              t('paidSubscriptions.modal.confirm', {
                amount: formatPkoin(selectedOffer.amount),
                name,
              })
            }}
          </label>
          <small>{{ t('paidSubscriptions.modal.howItWorks') }}</small>
        </template>
      </template>
      <p v-if="paymentError" role="alert">{{ paymentError }}</p>
    </SC_Offer>
    <template #actions>
      <OrbitButton v-if="!selectedOffer" variant="ghost" :disabled="paying" @click="close">{{
        t('paidSubscriptions.close')
      }}</OrbitButton>
      <OrbitButton
        v-if="selectedOffer"
        :busy="paying"
        :disabled="!confirmed || insufficient"
        @click="onPay"
        >{{
          t('paidSubscriptions.modal.pay', { amount: formatPkoin(selectedOffer.amount) })
        }}</OrbitButton
      >
    </template>
  </OrbitDialog>
  <PaymentReview
    v-if="quote"
    :quote="quote"
    v-model:checked="checked"
    :name="name + ' - ' + t('paidSubscriptions.plans.' + selectedPlan)"
    @resolve="resolve"
  />
</template>
