<template>
  <Modal
    :open="donateStore.isOpen"
    :width="420"
    :centered="true"
    :closable="!sending"
    :mask-closable="!sending"
    @cancel="handleCancel"
  >
    <template #title>{{ t('donate.title') }} <HelpLink topic="tips" /></template>
    <SC_ModalBody>
      <SC_DonateBody>
        <SC_Recipient>
          {{ t('donate.to') }} <strong>{{ recipientLabel }}</strong>
        </SC_Recipient>

        <SC_PresetRow>
          <SC_PresetBtn
            v-for="preset in PRESETS"
            :key="preset"
            type="button"
            :class="{ active: Number(amount) === preset }"
            :disabled="sending"
            @click="amount = String(preset)"
          >
            {{ preset }}
          </SC_PresetBtn>
        </SC_PresetRow>

        <SC_AmountInput
          v-model="amount"
          type="number"
          step="0.0001"
          min="0"
          inputmode="decimal"
          :placeholder="t('donate.amountPlaceholder')"
          :disabled="sending"
        />

        <SC_BalanceHint v-if="balance !== null">
          {{ t('donate.available', { amount: formattedBalance }) }}
        </SC_BalanceHint>

        <SC_FieldError v-if="validationError">{{ validationError }}</SC_FieldError>

        <!-- Кошельки в других валютах из профиля получателя: копируются нажатием. -->
        <SC_OtherWallets v-if="otherWallets.length">
          <SC_OtherWalletsTitle>{{ t('donate.otherWallets') }}</SC_OtherWalletsTitle>
          <SC_WalletRow
            v-for="wallet in otherWallets"
            :key="wallet.currency + wallet.address"
            type="button"
            :title="t('donate.copyAddress')"
            @click="copyWallet(wallet.address)"
          >
            <SC_WalletCurrency>{{ donationCurrencyLabel(wallet.currency) }}</SC_WalletCurrency>
            <SC_WalletAddress>{{ wallet.address }}</SC_WalletAddress>
            <CopyOutlined />
          </SC_WalletRow>
        </SC_OtherWallets>
      </SC_DonateBody>
    </SC_ModalBody>

    <template #footer>
      <SC_ModalActions>
        <Button type="default" :disabled="sending" @click="handleCancel">
          {{ t('donate.cancel') }}
        </Button>
        <Button type="primary" :loading="sending" :disabled="!canSend" @click="onSend">
          {{ t('donate.send') }}
        </Button>
      </SC_ModalActions>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Button from '@/components/button'
import { useEffectsStore } from '@/stores/effects-store'
import Modal, { SC_ModalBody, SC_ModalActions } from '@/components/modal'
import { CopyOutlined } from '@/components/icons'
import { donationCurrencyLabel } from '@/helpers/profile/donation-addresses'
import { useDonation, PRESETS } from '@/features/posts/use-donation'
import { playSound } from '@/services/app-sounds'
import {
  SC_DonateBody,
  SC_Recipient,
  SC_PresetRow,
  SC_PresetBtn,
  SC_AmountInput,
  SC_BalanceHint,
  SC_FieldError,
  SC_OtherWallets,
  SC_OtherWalletsTitle,
  SC_WalletRow,
  SC_WalletCurrency,
  SC_WalletAddress,
} from './styled'
import HelpLink from '@/b-components/help/help-link.vue'

const { t } = useI18n()
const effectsStore = useEffectsStore()
const {
  donateStore,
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
} = useDonation(() => {
  playSound('coin')
  if (typeof window !== 'undefined')
    effectsStore.triggerCoins(window.innerWidth / 2, window.innerHeight / 3)
})
</script>
