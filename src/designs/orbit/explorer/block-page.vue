<script setup lang="ts">
import { computed, toRef, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Box, ArrowLeftRight, ChevronLeft, ChevronRight } from '@lucide/vue'
import { useDocumentTitle } from '@/composables/use-document-title'
import { useBlockData } from '@/features/explorer/use-block-data'
import { formatExplorerPkoin } from '@/features/explorer/format-explorer'
import { formatTimeAgo, formatDateTimeExact } from '@/helpers/common/date-formatter'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitButton from '../controls/orbit-button.vue'
import ChainError from './chain-error.vue'
import ExplorerFrame from './explorer-frame.vue'
import HashValue from './hash-value.vue'
import TxList from './tx-list.vue'
import ChainField from './chain-field.vue'
import ChainShare from './chain-share.vue'
import { SC_Card } from './styled'
const props = defineProps<{ hashOrHeight: string }>()
const { t } = useI18n()
const {
  block,
  blockLoading,
  blockErrorMessage,
  txList,
  txLoading,
  txFetching,
  txError,
  canLoadMoreTx,
  loadMoreTx,
  pagerLabel,
  loadMoreLabel,
  confirmations,
  coinstakeInfo,
  coinstakeLabel,
  prevHash,
  nextHash,
  heightLabel,
  difficultyLabel,
  now,
  isConnected,
} = useBlockData(toRef(props, 'hashOrHeight'), useRouter())
const raw = ref(false)
watch(
  () => block.value?.hash,
  () => {
    raw.value = false
  }
)
const title = computed(() => t('explorerPage.blockShareTitle', { height: heightLabel.value }))
useDocumentTitle(() => title.value)
</script>
<template>
  <ExplorerFrame :connected="isConnected" v-slot="{ detailed }">
    <SC_Card v-if="blockLoading || blockErrorMessage">
      <OrbitSkeleton v-if="blockLoading" :rows="4" />
      <ChainError v-else :message="blockErrorMessage" />
    </SC_Card>
    <template v-else-if="block">
      <SC_Card :key="block.hash" data-testid="block">
        <div class="between">
          <h2><Box :size="21" />{{ title }}</h2>
          <ChainShare kind="block" :id="block.hash" :title="title" />
        </div>
        <div class="between">
          <RouterLink v-if="prevHash" class="line" :to="'/explorer/block/' + prevHash"
            ><ChevronLeft :size="17" />{{ t('explorerPage.blockNavPrev') }}</RouterLink
          >
          <RouterLink v-if="nextHash" class="line" :to="'/explorer/block/' + nextHash"
            >{{ t('explorerPage.blockNavNext') }}<ChevronRight :size="17"
          /></RouterLink>
        </div>
        <div class="facts">
          <ChainField
            :label="t('explorerPage.blockMetaTime')"
            :hint="formatTimeAgo(block.time, now)"
            ><b>{{ formatDateTimeExact(block.time) }}</b></ChainField
          >
          <ChainField :label="t('explorerPage.blockMetaNTx')"
            ><b>{{ block.nTx }}</b></ChainField
          >
          <ChainField :label="t('explorerPage.blockMetaConfirmations')" term="confirmations"
            ><b
              >{{ confirmations || '-' }}
              {{ confirmations === 1 ? t('explorerPage.blockMetaConfirmationsTip') : '' }}</b
            ></ChainField
          >
          <ChainField :label="t('explorerPage.blockMetaReward')" term="blockReward"
            ><b>{{
              coinstakeInfo
                ? formatExplorerPkoin(coinstakeInfo.reward) + ' PKOIN'
                : txLoading
                  ? t('explorerPage.loading')
                  : '-'
            }}</b></ChainField
          >
          <template v-if="detailed">
            <ChainField :label="t('explorerPage.blockMetaDifficulty')" term="difficulty"
              ><b>{{ difficultyLabel }} / {{ block.bits }}</b></ChainField
            >
            <ChainField :label="coinstakeLabel" term="staker"
              ><HashValue
                v-if="coinstakeInfo"
                kind="address"
                :value="coinstakeInfo.staker"
                full
              /><span v-else>{{ txLoading ? t('explorerPage.loading') : '-' }}</span></ChainField
            >
          </template>
        </div>
        <ChainField :label="t('explorerPage.blockMetaHash')" term="hash"
          ><HashValue :value="block.hash" :full="detailed"
        /></ChainField>
        <template v-if="detailed">
          <ChainField :label="t('explorerPage.blockMetaMerkle')" term="merkleRoot"
            ><HashValue :value="block.merkleroot" full
          /></ChainField>
          <ChainField v-if="prevHash" :label="t('explorerPage.blockNavPrev')" term="prevHash"
            ><HashValue kind="block" :value="prevHash" full
          /></ChainField>
          <ChainField v-if="nextHash" :label="t('explorerPage.blockNavNext')" term="nextHash"
            ><HashValue kind="block" :value="nextHash" full
          /></ChainField>
        </template>
        <OrbitButton variant="ghost" :aria-expanded="raw" @click="raw = !raw">{{
          t(raw ? 'explorerPage.rawJsonHide' : 'explorerPage.rawJsonShow')
        }}</OrbitButton>
        <pre v-if="raw">{{ JSON.stringify(block, null, 2) }}</pre>
      </SC_Card>
      <SC_Card data-testid="block-transactions">
        <div class="between">
          <h2><ArrowLeftRight :size="19" />{{ t('explorerPage.blockSectionTxTitle') }}</h2>
          <small>{{ pagerLabel }}</small>
        </div>
        <OrbitSkeleton v-if="txLoading" :rows="4" />
        <ChainError v-else-if="txError" :message="t('explorerPage.blockTxError')" />
        <template v-else>
          <TxList :rows="txList" :detailed="detailed" :now="now" />
          <OrbitButton v-if="canLoadMoreTx" variant="soft" :busy="txFetching" @click="loadMoreTx">{{
            loadMoreLabel
          }}</OrbitButton>
        </template>
      </SC_Card>
    </template>
  </ExplorerFrame>
</template>
