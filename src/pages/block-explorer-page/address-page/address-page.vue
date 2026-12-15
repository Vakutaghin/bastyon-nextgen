<template>
  <SC_AddrPageWork>
    <SC_AddrPagePage>
      <SC_AddrBreadcrumb>
        <RouterLink :to="{ name: 'explorer' }">{{ t('explorerPage.breadcrumbRoot') }}</RouterLink>
        <span> / {{ t('explorerPage.addressBreadcrumb') }}</span>
      </SC_AddrBreadcrumb>

      <SC_AddrTitleRow>
        <SC_AddrTitle>
          <HashLink :hash="address" full :copyable="true" :to="undefined" />
        </SC_AddrTitle>
        <SC_AddrTitleActions>
          <ShareButton
            v-if="address"
            :title="t('explorerPage.addressShareTitle', { address })"
            :url="publicExplorerUrl('address', address)"
            :chat-url="chatLinks.explorer('address', address)"
          />
          <AddressQr v-if="address" :address="address" />
        </SC_AddrTitleActions>
      </SC_AddrTitleRow>

      <SC_AddrSummary>
        <SC_AddrSummaryCard>
          <SC_AddrSummaryLabel>{{ t('explorerPage.summaryBalance') }}</SC_AddrSummaryLabel>
          <SC_AddrSummaryValue>
            <Skeleton v-if="infoLoading && !info" :width="160" :height="22" />
            <template v-else>{{ balanceLabel }}</template>
          </SC_AddrSummaryValue>
        </SC_AddrSummaryCard>
        <SC_AddrSummaryCard>
          <SC_AddrSummaryLabel>{{ t('explorerPage.summaryLastChange') }}</SC_AddrSummaryLabel>
          <SC_AddrSummaryValue>
            <Skeleton v-if="infoLoading && !info" :width="120" :height="22" />
            <template v-else>{{ lastChangeLabel }}</template>
          </SC_AddrSummaryValue>
        </SC_AddrSummaryCard>
        <SC_AddrSummaryCard>
          <SC_AddrSummaryLabel>{{ t('explorerPage.summaryProfileLink') }}</SC_AddrSummaryLabel>
          <SC_AddrSummaryValueProfile>
            <SC_InlineLink :to="{ name: 'profile', params: { userName: address } }">
              {{ t('explorerPage.openProfile') }}
            </SC_InlineLink>
          </SC_AddrSummaryValueProfile>
        </SC_AddrSummaryCard>
      </SC_AddrSummary>

      <SC_AddrTxSection>
        <SC_AddrTxSectionHeader>{{ t('explorerPage.addressSectionTx') }}</SC_AddrTxSectionHeader>

        <div v-if="txLoading && !txList.length">
          <SC_AddrTxRow v-for="i in 5" :key="`addr-tx-sk-${i}`">
            <SC_AddrTxTypeBadge><Skeleton :width="50" :height="12" /></SC_AddrTxTypeBadge>
            <Skeleton width="100%" :height="14" />
            <SC_AddrTxBlock><Skeleton :width="60" :height="12" /></SC_AddrTxBlock>
            <SC_AddrTxAge><Skeleton :width="60" :height="12" /></SC_AddrTxAge>
          </SC_AddrTxRow>
        </div>
        <ExplorerError
          v-else-if="txError"
          :message="t('explorerPage.addressTxError')"
          @retry="loadTxPage(false)"
        />
        <SC_Placeholder v-else-if="!txList.length">{{
          t('explorerPage.addressTxEmpty')
        }}</SC_Placeholder>
        <div v-else>
          <SC_AddrTxRow v-for="tx in txList" :key="tx.txid">
            <SC_AddrTxTypeBadge>{{ typeLabel(tx.type) }}</SC_AddrTxTypeBadge>
            <HashLink :hash="tx.txid" :to="{ name: 'explorer-tx', params: { txid: tx.txid } }" />
            <SC_AddrTxBlock>
              <SC_InlineLinkInherit
                :to="{ name: 'explorer-block', params: { hashOrHeight: tx.blockHash } }"
              >
                #{{ formatNumber(tx.height) }}
              </SC_InlineLinkInherit>
            </SC_AddrTxBlock>
            <SC_AddrTxAge :title="formatAbsTime(tx.nTime)">
              {{ formatRelTime(tx.nTime, now) }}
            </SC_AddrTxAge>
          </SC_AddrTxRow>
          <SC_LoadMoreFooter v-if="hasMoreTx">
            <SC_LoadMoreBtn type="button" :disabled="txLoading" @click="loadTxPage(false)">
              {{ txLoading ? t('explorerPage.loading') : t('explorerPage.loadMore') }}
            </SC_LoadMoreBtn>
          </SC_LoadMoreFooter>
        </div>
      </SC_AddrTxSection>
    </SC_AddrPagePage>
  </SC_AddrPageWork>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import HashLink from '../components/shared/hash-link.vue'
import AddressQr from '../components/shared/address-qr.vue'
import ShareButton from '../components/shared/share-button.vue'
import { chatLinks, publicExplorerUrl } from '@/helpers/common/share-origin'
import ExplorerError from '../components/shared/explorer-error.vue'
import { Skeleton } from '@/components'
import { formatExplorerNumber as formatNumber } from '../components/shared/format-explorer'
import {
  formatTimeAgo as formatRelTime,
  formatDateTimeExact as formatAbsTime,
} from '@/helpers/common/date-formatter'
import {
  SC_AddrPageWork,
  SC_AddrPagePage,
  SC_AddrBreadcrumb,
  SC_AddrTitleRow,
  SC_AddrTitle,
  SC_AddrTitleActions,
  SC_AddrSummary,
  SC_AddrSummaryCard,
  SC_AddrSummaryLabel,
  SC_AddrSummaryValue,
  SC_AddrSummaryValueProfile,
  SC_InlineLink,
  SC_InlineLinkInherit,
  SC_AddrTxSection,
  SC_AddrTxSectionHeader,
  SC_AddrTxRow,
  SC_AddrTxTypeBadge,
  SC_AddrTxAge,
  SC_AddrTxBlock,
  SC_LoadMoreFooter,
  SC_LoadMoreBtn,
  SC_Placeholder,
} from './address-page.styled'
import { useAddress } from '@/features/explorer/use-address'
defineOptions({ name: 'AddressPage' })

const p = defineProps<{ address: string }>()
const { t } = useI18n()
const {
  info,
  infoLoading,
  balanceLabel,
  lastChangeLabel,
  txLoading,
  txList,
  txError,
  hasMoreTx,
  loadTxPage,
  now,
  typeLabel,
} = useAddress(p)
</script>
