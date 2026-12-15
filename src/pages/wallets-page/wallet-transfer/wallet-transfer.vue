<template>
  <SC_TransferWidget>
    <SC_TransferSwitch>
      <SC_TransferSwitchBtn
        :disabled="sending"
        type="button"
        :active="mode === 'send'"
        @click="mode = 'send'"
      >
        {{ t('wallet.send') }}
      </SC_TransferSwitchBtn>
      <SC_TransferSwitchBtn
        :disabled="sending"
        type="button"
        :active="mode === 'receive'"
        @click="mode = 'receive'"
      >
        {{ t('wallet.receive') }}
      </SC_TransferSwitchBtn>
    </SC_TransferSwitch>

    <SC_TransferBody>
      <!-- Отправка -->
      <SC_TransferField v-if="quote" role="group" :aria-label="t('miniapps.paymentTitle')">
        <strong>{{ t('miniapps.paymentTitle') }}</strong>
        <p>{{ t('wallet.mainWallet') }}</p>
        <SC_TransferAddress>{{ quote.sender }}</SC_TransferAddress>
        <p>{{ t('donate.to') }} {{ receiverLogin }}</p>
        <SC_TransferAddress>{{ quote.target }}</SC_TransferAddress>
        <SC_TransferAddress v-if="quote.message">{{
          t('miniapps.paymentMessage', { message: quote.message })
        }}</SC_TransferAddress>
        <p>{{ t('wallet.netAmount') }} {{ formatPkoin(quote.value, 8) }} PKOIN</p>
        <p>{{ t('wallet.feeLabel') }} {{ formatPkoin(quote.fee, 8) }} PKOIN</p>
        <strong>{{ t('wallet.debit') }} {{ formatPkoin(quote.total, 8) }} PKOIN</strong>
        <template v-if="quote.previous">
          <SC_TransferError role="alert">{{ t('appMsg.broadcastStatusUnknown') }}</SC_TransferError>
          <SC_TransferAddress v-if="quote.previous.txid">{{
            quote.previous.txid
          }}</SC_TransferAddress>
          <label><input type="checkbox" v-model="checked" />{{ t('wallet.historyChecked') }}</label>
        </template>
        <SC_TransferRow>
          <SC_TransferCopyBtn type="button" @click="resolve(false)">{{
            t('common.cancel')
          }}</SC_TransferCopyBtn>
          <SC_TransferSubmit
            type="button"
            :disabled="!!quote.previous && !checked"
            @click="resolve(true)"
            >{{ t('miniapps.confirm') }}</SC_TransferSubmit
          >
        </SC_TransferRow>
      </SC_TransferField>
      <p v-else-if="sending" role="status">{{ t('wallet.sending') }}</p>
      <template v-else-if="mode === 'send'">
        <SC_TransferField>
          <SC_TransferLabel for="wallet-transfer-receiver">
            {{ t('wallet.receiverLabel') }}
          </SC_TransferLabel>
          <SC_TransferSearchWrap>
            <SC_TransferInput
              id="wallet-transfer-receiver"
              v-model="receiverSearchQuery"
              type="text"
              :placeholder="t('wallet.receiverPlaceholder')"
              autocomplete="off"
              @input="onSearchInput"
              @blur="onReceiverBlur"
            />
            <SC_TransferSearchDropdown
              v-if="showSearchDropdown && searchResults.length"
              v-anchored="FIELD_LIST"
            >
              <SC_TransferSearchItem
                v-for="user in searchResults"
                :key="user.address"
                type="button"
                @click="selectReceiver(user)"
              >
                {{ user.name || user.address }}
              </SC_TransferSearchItem>
            </SC_TransferSearchDropdown>
          </SC_TransferSearchWrap>
          <SC_TransferFieldError v-if="receiverAddressValidationError">
            {{ receiverAddressValidationError }}
          </SC_TransferFieldError>
          <SC_TransferSearchingHint v-else-if="searchLoading">
            {{ t('wallet.searching') }}
          </SC_TransferSearchingHint>
          <SC_TransferFieldError v-else-if="searchFailed">{{
            t('profile.searchError')
          }}</SC_TransferFieldError>
          <SC_TransferSearchingHint v-else-if="noResults">{{
            t('search.noResults')
          }}</SC_TransferSearchingHint>
          <SC_TransferLoginChip v-else-if="receiverLogin">
            <SC_TransferLoginChipText>{{
              t('wallet.login', { login: receiverLogin })
            }}</SC_TransferLoginChipText>
            <SC_TransferLoginChipRemove
              type="button"
              :aria-label="t('wallet.remove')"
              @click="clearReceiverLink"
            >
              ×
            </SC_TransferLoginChipRemove>
          </SC_TransferLoginChip>
        </SC_TransferField>
        <SC_TransferField>
          <SC_TransferLabel for="wallet-transfer-amount">{{
            t('wallet.amountLabel')
          }}</SC_TransferLabel>
          <SC_TransferInput
            id="wallet-transfer-amount"
            v-model="amount"
            type="text"
            inputmode="decimal"
            placeholder="0.00"
          />
          <SC_TransferFieldError v-if="amountError">{{ amountError }}</SC_TransferFieldError>
        </SC_TransferField>
        <SC_TransferField>
          <SC_TransferLabel for="wallet-transfer-message">
            {{ t('wallet.messageLabel') }}
          </SC_TransferLabel>
          <SC_TransferTextarea
            id="wallet-transfer-message"
            v-model="message"
            :placeholder="t('wallet.messagePlaceholder')"
          />
          <SC_TransferFieldHint>{{ t('wallet.messagePublicHint') }}</SC_TransferFieldHint>
        </SC_TransferField>
        <SC_TransferField>
          <SC_TransferLabel for="wallet-transfer-feemode">
            {{ t('wallet.feeLabel') }} <HelpLink topic="send-pkoin#fee" />
          </SC_TransferLabel>
          <Select id="wallet-transfer-feemode" v-model:value="feemode" :options="feeOptions" />
        </SC_TransferField>
        <SC_TransferSubmit type="button" :disabled="!canSend || sending" @click="doSend">
          {{ t('wallet.review') }}
        </SC_TransferSubmit>
      </template>

      <!-- Получение -->
      <template v-else>
        <SC_TransferField v-if="receiveAddressOptions.length > 1">
          <SC_TransferLabel for="wallet-transfer-receive-target">
            {{ t('wallet.receiveTo') }}
          </SC_TransferLabel>
          <Select
            id="wallet-transfer-receive-target"
            v-model:value="receiveTarget"
            :options="receiveAddressOptions"
          />
        </SC_TransferField>
        <template v-else-if="receiveAddressOptions.length === 1">
          <SC_TransferField>
            <SC_TransferLabel>{{ t('wallet.receiveTo') }}</SC_TransferLabel>
            <div>{{ receiveAddressOptions[0]?.label }}</div>
          </SC_TransferField>
        </template>

        <SC_TransferField v-if="!showReceiveAddress && selectedReceiveAddress">
          <SC_TransferSubmit type="button" @click="showReceiveAddress = true">
            {{ t('wallet.showReceiveAddress') }}
          </SC_TransferSubmit>
        </SC_TransferField>

        <template v-if="showReceiveAddress && selectedReceiveAddress">
          <SC_TransferField>
            <SC_TransferLabel>{{ t('wallet.receiveAddressLabel') }}</SC_TransferLabel>
            <SC_QrWrap v-if="qrDataUrl">
              <img :src="qrDataUrl" :alt="t('wallet.receiveQrAlt')" />
            </SC_QrWrap>
            <SC_TransferRow>
              <SC_TransferAddress>{{ selectedReceiveAddress }}</SC_TransferAddress>
              <SC_TransferCopyBtn type="button" @click="copyAddress">
                {{ copied ? t('wallet.copied') : t('wallet.copy') }} </SC_TransferCopyBtn
              ><SC_TransferFieldError v-if="copyFailed" role="alert">{{
                t('explorerShared.copyFailed')
              }}</SC_TransferFieldError>
            </SC_TransferRow>
          </SC_TransferField>
        </template>

        <SC_TransferLoginRequired v-else-if="!currentAddress">
          {{ t('wallet.loginToGetAddress') }}
        </SC_TransferLoginRequired>
      </template>

      <SC_TransferError v-if="error" role="alert">{{ error }}</SC_TransferError>
      <SC_TransferSuccess v-else-if="success" role="status">{{ success }}</SC_TransferSuccess>
      <SC_TransferAddress v-if="txid">{{ txid }}</SC_TransferAddress>
    </SC_TransferBody>
  </SC_TransferWidget>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Select from '@/components/select'
import { FIELD_LIST, vAnchored } from '@/components/ui-core/anchored'
import { formatPkoin } from '@/helpers/common/pkoin-formatter'
import { playSound } from '@/services/app-sounds'
import { useReceiveAddress } from '@/features/money/use-receive-address'
import { useWalletTransfer } from '@/features/money/transfer/use-wallet-transfer'
import {
  SC_TransferWidget,
  SC_TransferSwitch,
  SC_TransferSwitchBtn,
  SC_TransferBody,
  SC_TransferField,
  SC_TransferLabel,
  SC_TransferInput,
  SC_TransferTextarea,
  SC_TransferRow,
  SC_QrWrap,
  SC_TransferAddress,
  SC_TransferCopyBtn,
  SC_TransferSubmit,
  SC_TransferError,
  SC_TransferFieldError,
  SC_TransferFieldHint,
  SC_TransferSuccess,
  SC_TransferSearchingHint,
  SC_TransferLoginRequired,
  SC_TransferSearchWrap,
  SC_TransferSearchDropdown,
  SC_TransferSearchItem,
  SC_TransferLoginChip,
  SC_TransferLoginChipText,
  SC_TransferLoginChipRemove,
} from './wallet-transfer.styled'
import HelpLink from '@/b-components/help/help-link.vue'

const emit = defineEmits<{ sent: [] }>()

const { t } = useI18n()
const {
  mode,
  amount,
  message,
  feemode,
  feeOptions,
  error,
  success,
  sending,
  currentAddress,
  amountError,
  canSend,
  doSend,
  quote,
  resolve,
  checked,
  txid,
  receiverSearchQuery,
  receiverLogin,
  searchResults,
  searchLoading,
  showSearchDropdown,
  receiverAddressValidationError,
  onSearchInput,
  selectReceiver,
  clearReceiverLink,
  onReceiverBlur,
  searchFailed,
  noResults,
} = useWalletTransfer(() => {
  emit('sent')
  playSound('coin')
})

const {
  receiveTarget,
  showReceiveAddress,
  copied,
  copyFailed,
  qrDataUrl,
  receiveAddressOptions,
  selectedReceiveAddress,
  copyAddress,
} = useReceiveAddress()
</script>
