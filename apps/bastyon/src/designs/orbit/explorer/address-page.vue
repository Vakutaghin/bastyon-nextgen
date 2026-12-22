<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { QrCode, UserRound, RefreshCw, History, Blocks } from '@lucide/vue'
import { useAddress } from '@/features/explorer/use-address'
import { classifyWalletTx } from '@/features/money/classify-tx'
import { formatExplorerNumber, formatExplorerPkoin } from '@/features/explorer/format-explorer'
import { useExplorerWsUpdates } from '@/composables/use-explorer-ws-updates'
import { generateQRCode } from '@/blockchain/utils/qr-code'
import { formatTimeAgo, formatDateTimeExact } from '@/helpers/common/date-formatter'
import { useChainInfoStore } from '@/stores/chain-info-store'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import ExplorerFrame from './explorer-frame.vue'
import ChainShare from './chain-share.vue'
import ChainError from './chain-error.vue'
import HashValue from './hash-value.vue'
import { SC_Card, SC_Qr } from './styled'
const props = defineProps<{ address: string }>()
const { t } = useI18n()
const chain = useChainInfoStore()
const { isConnected } = useExplorerWsUpdates()
const {
  info,
  infoError,
  infoLoading,
  refreshInfo,
  balanceLabel,
  lastChangeLabel,
  txLoading,
  txList,
  txError,
  hasMoreTx,
  loadTxPage,
  now,
  typeLabel,
} = useAddress(props)
const rows = computed(() => {
  const mine = new Set([props.address])
  return txList.value.map((tx) => ({ tx, ...classifyWalletTx(tx, mine) }))
})
function refresh() {
  void refreshInfo()
  void loadTxPage(true)
}
const qr = ref('')
const enlarged = ref(false)
watch(
  () => props.address,
  async (address, _, onCleanup) => {
    let stale = false
    onCleanup(() => {
      stale = true
    })
    enlarged.value = false
    qr.value = ''
    const src = await generateQRCode(address, { width: 320, errorCorrectionLevel: 'M' }).catch(
      () => ''
    )
    if (!stale) qr.value = src
  },
  { immediate: true }
)
</script>
<template>
  <ExplorerFrame :connected="isConnected" v-slot="{ detailed }">
    <SC_Card class="hero" data-testid="chain-address">
      <div class="between">
        <h2>{{ t('explorerPage.addressBreadcrumb') }}</h2>
        <ChainShare
          kind="address"
          :id="address"
          :title="t('explorerPage.addressShareTitle', { address })"
        />
      </div>
      <HashValue :value="address" full />
      <div class="between">
        <div class="lead">
          <small>{{ t('explorerPage.summaryBalance') }}</small>
          <OrbitSkeleton v-if="infoLoading" :rows="1" />
          <ChainError
            v-else-if="infoError || !info"
            :message="t('explorerPage.errorNodeUnavailable')"
          />
          <template v-else>
            <strong>{{ balanceLabel }}</strong>
            <small>{{ t('explorerPage.summaryLastChange') }}</small>
            <RouterLink v-if="info.lastChange >= 0" :to="'/explorer/block/' + info.lastChange">{{
              lastChangeLabel
            }}</RouterLink>
            <span v-else>{{ lastChangeLabel }}</span>
          </template>
        </div>
        <OrbitButton v-if="qr" variant="soft" @click="enlarged = true"
          ><QrCode :size="20" />QR</OrbitButton
        >
      </div>
      <div class="line">
        <RouterLink class="line" :to="{ name: 'profile', params: { userName: address } }"
          ><UserRound :size="17" />{{ t('explorerPage.openProfile') }}</RouterLink
        >
        <OrbitButton variant="ghost" @click="chain.open({ kind: 'account', address })"
          ><Blocks :size="16" />{{ t('chainInfo.action') }}</OrbitButton
        >
      </div>
      <OrbitDialog
        v-model:open="enlarged"
        :title="t('explorerShared.qrCodeOfAddress', { address })"
      >
        <SC_Qr><img :src="qr" :alt="address" /><HashValue :value="address" full /></SC_Qr>
      </OrbitDialog>
    </SC_Card>
    <SC_Card data-testid="address-txs">
      <div class="between">
        <h2><History :size="19" />{{ t('explorerPage.addressSectionTx') }}</h2>
        <OrbitButton
          variant="soft"
          :disabled="txLoading"
          :icon-label="t('postCard.refresh')"
          @click="refresh"
          ><RefreshCw :size="17"
        /></OrbitButton>
      </div>
      <div class="entries" v-if="rows.length">
        <div class="entry" v-for="{ tx, direction, amount, semantic } in rows" :key="tx.txid">
          <div class="field">
            <RouterLink :to="{ name: 'explorer-tx', params: { txid: tx.txid } }"
              >{{ typeLabel(tx.type) }} <span v-if="detailed">({{ tx.type }})</span></RouterLink
            >
            <HashValue kind="tx" :value="tx.txid" :full="detailed" />
          </div>
          <div class="field" v-if="amount > 0">
            <b>{{ direction === 'in' ? '+' : '-' }}{{ formatExplorerPkoin(amount) }} PKOIN</b>
            <small v-if="semantic">{{ t('wallet.history.semantic.' + semantic) }}</small>
          </div>
          <div class="field">
            <RouterLink
              v-if="tx.blockHash || tx.height > 0"
              :to="'/explorer/block/' + (tx.blockHash || tx.height)"
              >#{{ formatExplorerNumber(tx.height) }}</RouterLink
            >
            <small v-if="tx.nTime" :title="formatDateTimeExact(tx.nTime)">{{
              formatTimeAgo(tx.nTime, now)
            }}</small>
          </div>
        </div>
      </div>
      <OrbitSkeleton v-else-if="txLoading" :rows="5" />
      <small v-else-if="!txError">{{ t('explorerPage.addressTxEmpty') }}</small>
      <small role="alert" v-if="txError">{{ t('explorerPage.addressTxError') }}</small>
      <OrbitButton
        v-if="hasMoreTx && (rows.length || txError)"
        :busy="txLoading"
        variant="soft"
        @click="loadTxPage()"
        >{{ t(txError ? 'explorerPage.errorRetry' : 'explorerPage.loadMore') }}</OrbitButton
      >
    </SC_Card>
  </ExplorerFrame>
</template>
