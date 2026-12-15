<template>
  <Modal
    :open="isOpen && !!payment"
    :ok-text="sending ? t('miniapps.sending') : t('miniapps.confirm')"
    :cancel-text="t('miniapps.cancel')"
    :ok-button-props="{ disabled: sending || blocked }"
    :cancel-button-props="{ disabled: sending }"
    :closable="!sending"
    :mask-closable="false"
    centered
    @ok="onConfirm"
    @cancel="onCancel"
  >
    <template #title
      >{{ t('miniapps.paymentTitle') }} <HelpLink topic="mini-app-payments"
    /></template>
    <SC_Wrap v-if="payment">
      <SC_AppRow v-if="appName">{{
        t('miniapps.paymentRequestedBy', { name: appName })
      }}</SC_AppRow>
      <!-- Платёж по ссылке магазина (ext): магазин, описание, товары. -->
      <template v-if="details">
        <SC_StoreRow v-if="details.store">
          {{ details.store.name
          }}<template v-if="details.store.site"> · {{ details.store.site }}</template>
        </SC_StoreRow>
        <SC_MessageRow v-if="details.description">{{ details.description }}</SC_MessageRow>
        <SC_RecieverList v-if="details.items?.length">
          <SC_RecieverRow v-for="(item, idx) in details.items" :key="idx">
            <span>{{
              item.count > 1
                ? t('miniapps.extItemCount', { name: item.name, count: item.count })
                : item.name
            }}</span>
            <SC_RecieverAmount>{{ formatAmount(item.value * item.count) }} PKOIN</SC_RecieverAmount>
          </SC_RecieverRow>
        </SC_RecieverList>
      </template>
      <SC_RecieverList>
        <SC_RecieverRow v-for="(r, idx) in payment.recievers" :key="idx">
          <SC_RecieverAddr>{{ r.address }}</SC_RecieverAddr>
          <SC_RecieverAmount>{{ formatAmount(r.amount) }} PKOIN</SC_RecieverAmount>
        </SC_RecieverRow>
      </SC_RecieverList>
      <SC_TotalRow>
        <span>{{ t('miniapps.paymentTotal') }}</span>
        <SC_TotalAmount>{{ formatAmount(total) }} PKOIN</SC_TotalAmount>
      </SC_TotalRow>
      <SC_FeeRow>
        {{ t('miniapps.paymentFee', { amount: formatAmount(estimatedFee), mode: feemodeLabel }) }}
      </SC_FeeRow>
      <SC_MessageRow v-if="message">{{ t('miniapps.paymentMessage', { message }) }}</SC_MessageRow>
      <template v-if="details">
        <SC_FeeRow v-if="details.expiresAt" :class="{ expired }">{{
          expired ? t('miniapps.extExpired') : t('miniapps.extExpires', { time: expiresText })
        }}</SC_FeeRow>
        <Input
          v-if="details.askEmail"
          v-model:value="email"
          type="email"
          autocomplete="email"
          :disabled="sending"
          :placeholder="t('miniapps.extEmail')"
          :aria-label="t('miniapps.extEmail')"
        />
        <Input
          v-if="details.askPhone"
          v-model:value="phone"
          type="tel"
          autocomplete="tel"
          :disabled="sending"
          :placeholder="t('miniapps.extPhone')"
          :aria-label="t('miniapps.extPhone')"
        />
        <SC_FeeRow v-if="details.callbackHost">{{
          details.sharesAccount
            ? t('miniapps.extCallbackAccount', { host: details.callbackHost })
            : t('miniapps.extCallback', { host: details.callbackHost })
        }}</SC_FeeRow>
      </template>
      <SC_Error v-if="error">{{ error }}</SC_Error>
    </SC_Wrap>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Input from '@/components/input'
import {
  SC_Wrap,
  SC_AppRow,
  SC_RecieverList,
  SC_RecieverRow,
  SC_RecieverAddr,
  SC_RecieverAmount,
  SC_TotalRow,
  SC_TotalAmount,
  SC_FeeRow,
  SC_MessageRow,
  SC_Error,
  SC_StoreRow,
} from './mini-app-payment-modal.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useMiniAppPaymentModal } from '@/features/mini-apps/use-mini-app-payment-modal'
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
