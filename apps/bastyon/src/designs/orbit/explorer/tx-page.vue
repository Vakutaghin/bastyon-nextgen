<script setup lang="ts">
import { toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDocumentTitle } from '@/composables/use-document-title'
import { useTxData } from '@/features/explorer/use-tx-data'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import ExplorerFrame from './explorer-frame.vue'
import ChainError from './chain-error.vue'
import TxRecord from './tx-record.vue'
import { SC_Card } from './styled'
const props = defineProps<{ txid: string }>()
const data = useTxData(toRef(props, 'txid'))
const { t } = useI18n()
useDocumentTitle(() => t('explorerPage.txShareTitle', { txid: props.txid }))
</script>
<template>
  <ExplorerFrame :connected="data.isConnected.value" v-slot="{ detailed }">
    <SC_Card data-testid="transaction">
      <OrbitSkeleton v-if="data.txLoading.value" :rows="5" />
      <ChainError v-else-if="data.errorMessage.value" :message="data.errorMessage.value" />
      <TxRecord v-else :data="data" :key="txid" :detailed="detailed" />
    </SC_Card>
  </ExplorerFrame>
</template>
