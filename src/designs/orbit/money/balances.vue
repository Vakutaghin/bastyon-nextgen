<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Wallet,
  Pencil,
  ExternalLink,
  QrCode,
  RefreshCw,
  ArrowLeftRight,
  Layers,
} from '@lucide/vue'
import { useWalletBalances } from '@/features/money/use-wallet-balances'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Panel } from './wallet.styled'
import ReceiveAddress from './receive-address.vue'

const { t } = useI18n()
const receiving = ref(false)
const {
  loading,
  error,
  currentAddress,
  accountBalance,
  sumWalletsBalance,
  totalBalance,
  additionalTableRows,
  formatBalance,
  loadBalances,
  initBalances,
  renameOpen,
  renameLabel,
  openRename,
  closeRename,
  saveRename,
} = useWalletBalances()
onMounted(initBalances)
</script>
<template>
  <SC_Panel class="overview" data-testid="wallet-summary" :aria-busy="loading">
    <div class="heading">
      <h2><Wallet :size="20" />{{ t('wallet.totalBalance') }}</h2>
      <OrbitButton
        variant="ghost"
        :busy="loading"
        :icon-label="t('postCard.refresh')"
        :title="t('postCard.refresh')"
        @click="loadBalances"
        ><RefreshCw v-if="!loading" :size="18"
      /></OrbitButton>
    </div>
    <OrbitSkeleton v-if="loading && totalBalance == null" :rows="2" />
    <template v-else>
      <strong class="total">{{ formatBalance(totalBalance) }}</strong>
      <div class="split">
        <div>
          <small>{{ t('wallet.mainWallet') }}</small
          ><b>{{ formatBalance(accountBalance) }}</b>
        </div>
        <div>
          <small>{{ t('wallet.additionalWallets') }}</small
          ><b>{{ formatBalance(sumWalletsBalance) }}</b>
        </div>
      </div>
    </template>
    <div v-if="!loading && (error || totalBalance == null)" class="row" role="alert">
      {{ error || t('wallet.errorLoadBalances') }}
      <OrbitButton variant="soft" @click="loadBalances">{{
        t('messenger.history.retry')
      }}</OrbitButton>
    </div>
    <div class="row">
      <OrbitButton @click="receiving = true"
        ><QrCode :size="18" />{{ t('wallet.receive') }}</OrbitButton
      >
      <RouterLink
        class="chip"
        :to="{ name: 'wallets', query: { tab: 'buy' } }"
        data-testid="wallet-buy-link"
        ><ArrowLeftRight :size="17" />{{ t('wallet.tabBuySell') }}</RouterLink
      >
    </div>
  </SC_Panel>
  <SC_Panel v-if="currentAddress">
    <h2><Wallet :size="19" />{{ t('wallet.mainWallet') }}</h2>
    <RouterLink
      class="address"
      :to="'/explorer/address/' + encodeURIComponent(currentAddress)"
      :title="t('wallet.openInExplorer')"
    >
      <code>{{ currentAddress }}</code
      ><ExternalLink :size="17" />
    </RouterLink>
  </SC_Panel>
  <SC_Panel>
    <h2><Layers :size="19" />{{ t('wallet.additionalWallets') }}</h2>
    <small>{{ t('wallet.additionalWalletsReadOnly') }}</small>
    <div
      v-for="row in additionalTableRows"
      :key="row.address"
      data-testid="additional-wallet"
      class="item"
    >
      <div class="heading">
        <div>
          <b v-if="row.label">{{ row.label }}</b>
          <RouterLink
            class="address"
            :to="'/explorer/address/' + encodeURIComponent(row.address)"
            :title="t('wallet.openInExplorer')"
            ><code>{{ row.address }}</code
            ><ExternalLink :size="16"
          /></RouterLink>
        </div>
        <OrbitButton
          variant="ghost"
          :icon-label="t('wallet.renameWallet')"
          :title="t('wallet.renameWallet')"
          @click="openRename(row.address, row.label)"
          ><Pencil :size="16"
        /></OrbitButton>
      </div>
      <strong>{{ formatBalance(row.balance) }}</strong>
    </div>
  </SC_Panel>
  <OrbitDialog :open="renameOpen" :title="t('wallet.renameWallet')" @update:open="closeRename">
    <OrbitField
      v-model="renameLabel"
      :label="t('wallet.walletLabelPlaceholder')"
      maxlength="40"
      @keydown.enter.prevent="saveRename"
    />
    <template #actions
      ><OrbitButton variant="ghost" @click="closeRename">{{ t('wallet.renameCancel') }}</OrbitButton
      ><OrbitButton @click="saveRename">{{ t('wallet.renameSave') }}</OrbitButton></template
    >
  </OrbitDialog>
  <OrbitDialog v-model:open="receiving" :title="t('wallet.receiveAddressLabel')">
    <ReceiveAddress v-if="receiving" />
  </OrbitDialog>
</template>
