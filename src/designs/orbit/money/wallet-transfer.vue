<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import { ArrowUpRight, ArrowDownLeft, X, CircleHelp } from '@lucide/vue'
import { MAX_OP_RETURN_BYTES } from '@/helpers/common/op-return'
import { useWalletTransfer } from '@/features/money/transfer/use-wallet-transfer'
import { useSpendableBalance } from '@/features/money/use-spendable-balance'
import { useElementRef } from '@/services/layers/trigger'
import { vFieldList } from '../overlays/field-list'
import OrbitField from '../controls/orbit-field.vue'
import OrbitButton from '../controls/orbit-button.vue'
import ReceiveAddress from './receive-address.vue'
import PaymentReview from './payment-review.vue'
import { SC_Panel } from './wallet.styled'
import { SC_Transfer } from './transfer.styled'
const { t } = useI18n()
const { el: receiver, setRef: setReceiver } = useElementRef()
const {
  mode,
  amount,
  message,
  bytes,
  feemode,
  feeOptions,
  error,
  success,
  txid,
  sending,
  currentAddress,
  amountError,
  canSend,
  doSend,
  quote,
  resolve,
  checked,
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
} = useWalletTransfer(() => void reload())
const { formattedBalance, failed, reload } = useSpendableBalance(() => mode.value === 'send')
function closeResults() {
  showSearchDropdown.value = false
}
</script>
<template>
  <SC_Panel data-testid="wallet-transfer">
    <div class="periods">
      <OrbitButton
        variant="soft"
        :aria-pressed="mode === 'send'"
        :disabled="sending"
        @click="mode = 'send'"
        ><ArrowUpRight :size="17" />{{ t('wallet.send') }}</OrbitButton
      >
      <OrbitButton
        variant="soft"
        :aria-pressed="mode === 'receive'"
        :disabled="sending"
        @click="mode = 'receive'"
        ><ArrowDownLeft :size="17" />{{ t('wallet.receive') }}</OrbitButton
      >
    </div>
    <div>
      <b>{{ t('wallet.mainWallet') }}</b
      ><small>{{ currentAddress }}</small>
    </div>
    <ReceiveAddress v-if="mode === 'receive'" />
    <SC_Transfer v-else>
      <small v-if="formattedBalance">{{
        t('donate.available', { amount: formattedBalance })
      }}</small>
      <div v-else-if="failed" class="row">
        <small role="alert">{{ t('wallet.errorLoadBalances') }}</small>
        <OrbitButton variant="soft" :disabled="sending" @click="reload">{{
          t('profile.searchRetry')
        }}</OrbitButton>
      </div>
      <small v-else role="status">{{ t('wallet.loading') }}</small>
      <OrbitField
        :ref="setReceiver"
        v-model="receiverSearchQuery"
        :label="t('wallet.receiverLabel')"
        :placeholder="t('wallet.receiverPlaceholder')"
        autocomplete="off"
        autocapitalize="none"
        :spellcheck="false"
        :disabled="sending"
        :error="
          receiverAddressValidationError || (searchFailed ? t('profile.searchError') : undefined)
        "
        :hint="
          searchLoading
            ? t('wallet.searching')
            : noResults
              ? t('search.noResults')
              : receiverLogin
                ? t('wallet.login', { login: receiverLogin })
                : undefined
        "
        @update:model-value="onSearchInput"
        @blur="onReceiverBlur"
        @keydown.esc="closeResults"
      >
        <template #suffix
          ><OrbitButton
            v-if="receiverSearchQuery"
            :disabled="sending"
            variant="ghost"
            :icon-label="t('wallet.remove')"
            @click="clearReceiverLink"
            ><X :size="17" /></OrbitButton
        ></template>
      </OrbitField>
      <OrbitButton v-if="searchFailed" variant="soft" @click="onSearchInput">{{
        t('profile.searchRetry')
      }}</OrbitButton>
      <div
        v-if="showSearchDropdown"
        v-field-list="{ anchor: receiver, dismiss: closeResults }"
        class="results"
        @mousedown.prevent
        @keydown.esc="closeResults"
      >
        <button
          v-for="user in searchResults"
          type="button"
          :key="user.address"
          @click="selectReceiver(user)"
        >
          <b v-if="user.name">{{ user.name }}</b
          ><small>{{ user.address }}</small>
        </button>
      </div>
      <OrbitField
        v-model="amount"
        :label="t('wallet.amountLabel')"
        :error="amountError"
        inputmode="decimal"
        placeholder="0.00"
        :disabled="sending"
      />
      <label
        >{{ t('wallet.messageLabel') }}
        <textarea
          v-model="message"
          rows="2"
          :placeholder="t('wallet.messagePlaceholder')"
          :disabled="sending"
        />
        <small>{{ bytes }} / {{ MAX_OP_RETURN_BYTES }} - {{ t('wallet.messagePublicHint') }}</small>
      </label>
      <div class="heading">
        <b>{{ t('wallet.feeLabel') }}</b
        ><TopicLink topic="send-pkoin#fee" :aria-label="t('help.title')"
          ><CircleHelp :size="19"
        /></TopicLink>
      </div>
      <div class="periods">
        <button
          v-for="option in feeOptions"
          :key="option.value"
          type="button"
          :aria-pressed="feemode === option.value"
          :disabled="sending"
          @click="feemode = option.value"
        >
          {{ option.label }}
        </button>
      </div>
      <OrbitButton :disabled="!canSend" :busy="sending" @click="doSend">{{
        t(sending ? 'wallet.sending' : 'wallet.review')
      }}</OrbitButton>
      <div v-if="error || success" :role="error ? 'alert' : 'status'" class="receipt">
        {{ error || success }}
        <code v-if="txid">{{ txid }}</code>
        <RouterLink v-if="txid" to="/wallets?tab=history">{{ t('wallet.tabHistory') }}</RouterLink>
      </div>
    </SC_Transfer>
    <PaymentReview
      v-if="quote"
      :quote="quote"
      :name="receiverLogin"
      v-model:checked="checked"
      @resolve="resolve"
    />
  </SC_Panel>
</template>
