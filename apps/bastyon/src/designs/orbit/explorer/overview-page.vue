<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowUpRight, Box, Blocks, ArrowLeftRight, Network } from '@lucide/vue'
import { useOverview } from '@/features/explorer/use-overview'
import { formatExplorerNumber } from '@/features/explorer/format-explorer'
import { useBlockTransactions } from '@/composables/use-block-explorer-queries'
import { useExplorerWsUpdates } from '@/composables/use-explorer-ws-updates'
import { formatTimeAgo, formatDateTimeExact } from '@/helpers/common/date-formatter'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import ChainError from './chain-error.vue'
import ExplorerFrame from './explorer-frame.vue'
import HashValue from './hash-value.vue'
import ChainField from './chain-field.vue'
import TxList from './tx-list.vue'
import { SC_Card, SC_Columns } from './styled'
const ActivityChart = defineAsyncComponent(() => import('./activity-chart.vue'))
const { t } = useI18n()
const { isConnected } = useExplorerWsUpdates()
const {
  nodeInfoLoading,
  nodeInfoError,
  lastBlocksLoading,
  lastBlocksError,
  now,
  nodeInfoData,
  tipHeightLabel,
  tipHash,
  tipTime,
  tipNtxLabel,
  chainLabel,
  versionLabel,
  netStakeLabel,
  emissionLabel,
  lastBlocks,
  serverLabel,
} = useOverview()
const { data: recent, isLoading, error } = useBlockTransactions(tipHash, 0, 6)
const rows = computed(() => (Array.isArray(recent.value?.data) ? recent.value.data : []))
</script>
<template>
  <ExplorerFrame :connected="isConnected" v-slot="{ detailed }">
    <SC_Card :class="{ hero: !detailed }">
      <OrbitSkeleton v-if="nodeInfoLoading" :rows="2" />
      <ChainError
        v-else-if="nodeInfoError || !tipHash"
        :message="t('explorerPage.errorNodeUnavailable')"
      />
      <template v-else-if="!detailed">
        <div class="lead">
          <h2><Box :size="20" />{{ t('explorerPage.statHeightHint') }}</h2>
          <strong>{{ tipHeightLabel }}</strong>
          <small :title="formatDateTimeExact(tipTime)"
            >{{ tipNtxLabel }} / {{ formatTimeAgo(tipTime, now) }}</small
          >
          <RouterLink class="cta" :to="'/explorer/block/' + tipHash"
            >{{ t('explorerPage.openBlock') }}<ArrowUpRight :size="17"
          /></RouterLink>
        </div>
        <div class="art" aria-hidden="true">
          <Box v-for="i in 5" :key="i" :stroke-width="0.85" />
        </div>
      </template>
      <div v-else class="facts">
        <ChainField
          :label="t('explorerPage.statHeight')"
          term="height"
          :hint="t('explorerPage.statHeightHint')"
          ><RouterLink :to="'/explorer/block/' + tipHash">{{
            tipHeightLabel
          }}</RouterLink></ChainField
        >
        <ChainField
          :label="t('explorerPage.statEmission')"
          term="emission"
          :hint="t('explorerPage.statEmissionHint')"
          ><b>{{ emissionLabel }}</b></ChainField
        >
        <ChainField :label="t('explorerPage.statNodeVersion')" :hint="chainLabel"
          ><b>{{ versionLabel }}</b></ChainField
        >
        <ChainField
          :label="t('explorerPage.statNetStakeWeight')"
          term="netStakeWeight"
          :hint="t('explorerPage.statNetStakeWeightHint')"
          ><b :title="String(nodeInfoData?.netstakeweight ?? '')">{{
            netStakeLabel
          }}</b></ChainField
        >
      </div>
    </SC_Card>
    <ActivityChart v-if="detailed" />
    <SC_Columns>
      <SC_Card>
        <h2><Blocks :size="19" />{{ t('explorerPage.sectionLatestBlocks') }}</h2>
        <OrbitSkeleton v-if="lastBlocksLoading" :rows="5" />
        <ChainError
          v-else-if="lastBlocksError || !lastBlocks.length"
          :message="t('explorerPage.errorLoadBlocks')"
        />
        <div v-else class="entries" data-testid="latest-blocks">
          <div v-for="b in lastBlocks.slice(0, detailed ? 20 : 6)" :key="b.hash" class="entry">
            <RouterLink :to="'/explorer/block/' + b.hash"
              >#{{ formatExplorerNumber(b.height) }}</RouterLink
            >
            <HashValue v-if="detailed" kind="block" :value="b.hash" />
            <span>{{ t('explorerPage.txCount', { n: b.ntx }) }}</span>
            <small :title="formatDateTimeExact(b.time)">{{ formatTimeAgo(b.time, now) }}</small>
          </div>
        </div>
      </SC_Card>
      <div class="stack">
        <SC_Card v-if="detailed">
          <h2><Network :size="19" />{{ t('explorerPage.sectionNetworkInfo') }}</h2>
          <template v-if="tipHash">
            <small>{{
              t('explorerPage.mainSubtitle', {
                chain: chainLabel,
                height: tipHeightLabel,
                age: formatTimeAgo(tipTime, now),
              })
            }}</small>
            <HashValue kind="block" :value="tipHash" full />
          </template>
          <small>{{ t('explorerPage.decentralizationNote', { server: serverLabel }) }}</small>
          <RouterLink to="/explorer/network">{{ t('explorerPage.linkPeers') }}</RouterLink>
        </SC_Card>
        <SC_Card v-if="tipHash">
          <h2>
            <ArrowLeftRight :size="19" /><RouterLink :to="'/explorer/block/' + tipHash"
              >{{ t('explorerPage.blockSectionTxTitle') }} {{ tipHeightLabel }}</RouterLink
            >
          </h2>
          <OrbitSkeleton v-if="isLoading" :rows="4" />
          <ChainError v-else-if="error" :message="t('explorerPage.blockTxError')" />
          <TxList v-else :rows="rows" :detailed="detailed" :now="now" />
        </SC_Card>
      </div>
    </SC_Columns>
  </ExplorerFrame>
</template>
