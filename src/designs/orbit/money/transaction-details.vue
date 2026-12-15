<script setup lang="ts">
import { computed } from 'vue'
import { useTxData } from '@/features/explorer/use-tx-data'
import type { Transaction } from '@/types/rpc-responses/get-transactions'
import TxRecord from '../explorer/tx-record.vue'
import { provideNestedLinks } from '../explorer/use-tx-preview'
provideNestedLinks()
const props = defineProps<{ entry: Transaction }>()
const data = useTxData(
  computed(() => props.entry.txid),
  { rememberVisit: false, fallback: props.entry }
)
</script>
<template>
  <TxRecord :data="data" embedded />
</template>
