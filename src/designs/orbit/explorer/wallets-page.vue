<script setup lang="ts">
import { Wallet, Activity } from '@lucide/vue'
import { useExplorerWsUpdates } from '@/composables/use-explorer-ws-updates'
import { useWalletRanking } from '@/features/explorer/use-large-wallets'
import { useActiveRanking } from '@/features/explorer/use-top-addresses'
import { formatExplorerPkoin } from '@/features/explorer/format-explorer'
import { STAKER_BLOCKS, formatShare } from '@/helpers/explorer/large-wallets'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import ExplorerFrame from './explorer-frame.vue'
import HashValue from './hash-value.vue'
import { SC_Card } from './styled'
const { isConnected } = useExplorerWsUpdates()
const {
  SHORT,
  expanded,
  rows,
  blocksTotal,
  loading,
  failed,
  visibleRows,
  emissionLabel,
  hint,
  nameOf,
  t,
} = useWalletRanking()
const {
  expanded: showAll,
  maxShown,
  isLoading,
  error,
  hasMore,
  visibleAddresses,
  hint: activeHint,
  toggleShowAll,
} = useActiveRanking()
</script>
<template>
  <ExplorerFrame :connected="isConnected" v-slot="{ detailed }">
    <SC_Card data-testid="large-wallets">
      <h2><Wallet :size="19" />{{ t('explorerPage.walletsTitle') }}</h2>
      <details :open="detailed">
        <summary>{{ t('explorerPage.walletsNote', { blocks: STAKER_BLOCKS }) }}</summary>
        <small>{{ t('explorerPage.walletsTooltip') }}</small>
      </details>
      <small role="status">{{ hint }}</small>
      <OrbitSkeleton v-if="!rows.length && loading" :rows="6" />
      <small v-else-if="!rows.length">{{
        t(failed ? 'explorerPage.walletsError' : 'explorerPage.walletsEmpty')
      }}</small>
      <div class="entries" v-else>
        <div v-for="(row, i) in visibleRows" :key="row.address" class="entry">
          <div class="field">
            <div class="line">
              <small>{{ i + 1 }}</small
              ><HashValue kind="address" :value="row.address" :full="detailed" />
            </div>
            <RouterLink
              v-if="nameOf(row.address)"
              :to="{ name: 'profile', params: { userName: row.address } }"
              >{{ nameOf(row.address) }}</RouterLink
            >
            <div class="line">
              <small
                v-if="row.stakedBlocks"
                :title="t('explorerPage.walletsStakedTooltip', { total: blocksTotal })"
                >{{
                  t('explorerPage.walletsStaked', { n: row.stakedBlocks, total: blocksTotal })
                }}</small
              >
              <small v-if="row.active" :title="t('explorerPage.walletsActiveTooltip')">{{
                t('explorerPage.walletsActive')
              }}</small>
            </div>
          </div>
          <div class="field">
            <strong>{{ formatExplorerPkoin(row.balance, detailed ? 8 : 2) }} PKOIN</strong>
            <small
              v-if="row.share !== null"
              :title="t('explorerPage.walletsShareTooltip', { emission: emissionLabel })"
              >{{ t('explorerPage.walletsShare', { share: formatShare(row.share) }) }}</small
            >
          </div>
        </div>
      </div>
      <OrbitButton
        v-if="rows.length > SHORT"
        variant="soft"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
        >{{
          expanded
            ? t('explorerPage.walletsCollapse')
            : t('explorerPage.walletsExpand', { n: rows.length })
        }}</OrbitButton
      >
    </SC_Card>
    <SC_Card data-testid="active-addresses">
      <h2><Activity :size="19" />{{ t('explorerPage.topAddressesTitle') }}</h2>
      <details :open="detailed" v-if="activeHint">
        <summary>{{ activeHint }}</summary>
        <small>{{ t('explorerPage.topAddressesTooltip') }}</small>
      </details>
      <OrbitSkeleton v-if="isLoading" :rows="5" />
      <small v-else-if="!visibleAddresses.length">{{
        t(error ? 'explorerPage.topAddressesError' : 'explorerPage.topAddressesEmpty')
      }}</small>
      <div class="entries" v-else>
        <div v-for="(row, i) in visibleAddresses" :key="row.address" class="entry">
          <div class="line">
            <small>{{ i + 1 }}</small
            ><HashValue kind="address" :value="row.address" :full="detailed" />
          </div>
          <div class="field">
            <strong :title="t('explorerPage.topAddressesVolumeTooltip')"
              >{{ formatExplorerPkoin(row.volumeIn + row.volumeOut) }} PKOIN</strong
            >
            <small :title="t('explorerPage.topAddressesCountTooltip')">{{
              t('explorerPage.topAddressesTxCount', { n: row.txCount })
            }}</small>
          </div>
        </div>
      </div>
      <OrbitButton v-if="hasMore" :aria-expanded="showAll" variant="soft" @click="toggleShowAll">{{
        showAll
          ? t('explorerPage.topAddressesCollapse')
          : t('explorerPage.topAddressesExpand', { n: maxShown })
      }}</OrbitButton>
    </SC_Card>
  </ExplorerFrame>
</template>
