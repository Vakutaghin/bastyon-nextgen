<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowUpRight } from '@lucide/vue'
import { actionForTxType } from '@/features/explorer/tx-type-labels'
import type { TxData } from '@/features/explorer/use-tx-data'
import { formatExplorerPkoin as amount } from '@/features/explorer/format-explorer'
import { formatTimeAgo, formatDateTimeExact } from '@/helpers/common/date-formatter'
import { opReturnText } from '@/helpers/common/op-return'
import OrbitButton from '../controls/orbit-button.vue'
import ChainShare from './chain-share.vue'
import ChainField from './chain-field.vue'
import HashValue from './hash-value.vue'
import TxPayload from './tx-payload.vue'
import { SC_Transaction } from './record.styled'
const props = defineProps<{ data: TxData; detailed?: boolean; embedded?: boolean }>()
const { t } = useI18n()
const { tx, confirmations, typeLabel, totalIn, totalOut, feeLabel, pocketPayload, rawJson, now } =
  props.data
const showRaw = ref(false)
</script>
<template>
  <SC_Transaction v-if="tx">
    <div class="row">
      <strong
        >{{ detailed || embedded ? typeLabel : actionForTxType(tx.type) }}
        <template v-if="detailed || embedded">({{ tx.type }})</template></strong
      >
      <ChainShare
        kind="tx"
        :id="tx.txid"
        :title="t('explorerPage.txShareTitle', { txid: tx.txid })"
      />
    </div>
    <ChainField :label="t('explorerPage.txMetaTxid')" term="txid"
      ><HashValue :value="tx.txid" :full="detailed || embedded"
    /></ChainField>
    <div class="facts">
      <ChainField :label="t('explorerPage.txMetaBlock')">
        <RouterLink
          v-if="tx.blockHash || tx.height > 0"
          :to="'/explorer/block/' + (tx.blockHash || tx.height)"
          >#{{ tx.height }}</RouterLink
        >
        <span v-else>{{ t('header.awaitingConfirmation') }}</span>
        <HashValue
          v-if="tx.blockHash && (detailed || embedded)"
          kind="block"
          :value="tx.blockHash"
        />
      </ChainField>
      <ChainField :label="t('explorerPage.blockMetaConfirmations')" term="confirmations">
        <b>{{ confirmations || '-' }}</b>
      </ChainField>
      <ChainField
        v-if="tx.nTime"
        :label="t('explorerPage.blockMetaTime')"
        :hint="formatTimeAgo(tx.nTime, now)"
        ><b>{{ formatDateTimeExact(tx.nTime) }}</b></ChainField
      >
      <ChainField :label="t('explorerPage.txMetaFee')" term="fee"
        ><b>{{
          feeLabel ? feeLabel + ' PKOIN' : t('explorerPage.txMetaFeeUnknown')
        }}</b></ChainField
      >
    </div>
    <TxPayload v-if="pocketPayload" :payload="pocketPayload" :detailed="detailed" />
    <ChainField
      v-else-if="detailed"
      :label="t('explorerPage.txMetaPocketnet')"
      term="pocketPayload"
      >{{ t('explorerPage.txMetaPocketnetEmpty') }}</ChainField
    >
    <details :open="detailed">
      <summary>
        {{ t('explorerPage.txIoHeaderVin') }} ({{ tx.vin.length }}) - {{ amount(totalIn) }} PKOIN
      </summary>
      <ChainField :label="t('explorerPage.txMetaVin')" term="vin" />
      <div v-for="(input, i) in tx.vin" :key="i" class="record">
        <b v-if="input.value !== undefined">{{ amount(input.value) }} PKOIN</b>
        <HashValue v-if="input.address" :value="input.address" kind="address" full />
        <span v-else-if="input.coinbase">{{ t('explorerPage.txIoCoinbase') }}</span>
        <div class="line" v-if="input.txid">
          {{ t('explorerPage.txIoVinFrom') }} <HashValue :value="input.txid" kind="tx" /> #{{
            input.vout
          }}
        </div>
      </div>
    </details>
    <details :open="detailed">
      <summary>
        {{ t('explorerPage.txIoHeaderVout') }} ({{ tx.vout.length }}) - {{ amount(totalOut) }} PKOIN
      </summary>
      <ChainField :label="t('explorerPage.txMetaVout')" term="vout" />
      <div v-for="out in tx.vout" :key="out.n" class="record">
        <span
          >#{{ out.n }} <b>{{ amount(out.value) }} PKOIN</b></span
        >
        <HashValue
          v-for="address in out.scriptPubKey?.addresses?.filter(Boolean)"
          :key="address"
          kind="address"
          :value="address"
          full
        />
        <template v-if="!out.scriptPubKey?.addresses?.some(Boolean)">
          <ChainField :label="t('explorerPage.txIoOpReturn')" term="opReturn" />
          <span v-if="tx.type === 1">{{ opReturnText(out.scriptPubKey?.hex ?? '') }}</span>
        </template>
        <code v-if="detailed && out.scriptPubKey?.hex">{{ out.scriptPubKey.hex }}</code>
      </div>
    </details>
    <OrbitButton variant="ghost" :aria-expanded="showRaw" @click="showRaw = !showRaw">{{
      t(showRaw ? 'explorerPage.rawJsonHide' : 'explorerPage.rawJsonShow')
    }}</OrbitButton>
    <pre v-if="showRaw">{{ rawJson }}</pre>
    <RouterLink v-if="embedded" :to="{ name: 'explorer-tx', params: { txid: tx.txid } }"
      >{{ t('chainInfo.openInExplorer') }} <ArrowUpRight :size="16"
    /></RouterLink>
  </SC_Transaction>
</template>
