<script setup lang="ts">
import { useMiniAppPaymentModal } from '@/features/mini-apps/use-mini-app-payment-modal'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import TopicLink from '../help/topic-link.vue'
import { SC_Content } from './styled'
const {
  t,
  isOpen,
  appName,
  payment,
  message,
  total,
  feemodeLabel,
  sending,
  error,
  details,
  email,
  phone,
  expired,
  expiresText,
  blocked,
  estimatedFee,
  formatAmount,
  onConfirm,
  onCancel,
} = useMiniAppPaymentModal()
</script>
<template>
  <OrbitDialog
    v-if="payment"
    :open="isOpen"
    :title="t('miniapps.paymentTitle')"
    :persistent="sending"
    @update:open="onCancel"
  >
    <SC_Content>
      <div class="row">
        <strong v-if="appName">{{ t('miniapps.paymentRequestedBy', { name: appName }) }}</strong
        ><TopicLink topic="mini-app-payments" />
      </div>
      <template v-if="details">
        <b v-if="details.store">{{ details.store.name }} {{ details.store.site }}</b>
        <p v-if="details.description">{{ details.description }}</p>
        <div class="row" v-for="(item, i) in details.items" :key="i">
          <span>{{
            item.count > 1
              ? t('miniapps.extItemCount', { name: item.name, count: item.count })
              : item.name
          }}</span
          ><strong>{{ formatAmount(item.value * item.count) }} PKOIN</strong>
        </div>
      </template>
      <div class="row" v-for="(r, i) in payment.recievers" :key="i">
        <code>{{ r.address }}</code
        ><b>{{ formatAmount(r.amount) }} PKOIN</b>
      </div>
      <div class="row total">
        {{ t('miniapps.paymentTotal') }}<strong>{{ formatAmount(total) }} PKOIN</strong>
      </div>
      <small>{{
        t('miniapps.paymentFee', { amount: formatAmount(estimatedFee), mode: feemodeLabel })
      }}</small>
      <p v-if="message">{{ t('miniapps.paymentMessage', { message }) }}</p>
      <template v-if="details">
        <p v-if="details.expiresAt" :role="expired ? 'alert' : 'status'">
          {{ expired ? t('miniapps.extExpired') : t('miniapps.extExpires', { time: expiresText }) }}
        </p>
        <OrbitField
          v-if="details.askEmail"
          v-model="email"
          type="email"
          autocomplete="email"
          :disabled="sending"
          :label="t('miniapps.extEmail')"
        />
        <OrbitField
          v-if="details.askPhone"
          v-model="phone"
          type="tel"
          autocomplete="tel"
          :disabled="sending"
          :label="t('miniapps.extPhone')"
        />
        <small v-if="details.callbackHost">{{
          t(details.sharesAccount ? 'miniapps.extCallbackAccount' : 'miniapps.extCallback', {
            host: details.callbackHost,
          })
        }}</small>
      </template>
      <p v-if="error" role="alert">{{ error }}</p>
    </SC_Content>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="sending" @click="onCancel">{{
        t('miniapps.cancel')
      }}</OrbitButton>
      <OrbitButton :disabled="blocked" :busy="sending" @click="onConfirm">{{
        t(sending ? 'miniapps.sending' : 'miniapps.confirm')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
