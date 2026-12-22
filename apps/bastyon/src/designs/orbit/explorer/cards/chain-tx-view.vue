<script setup lang="ts">
import { toRef } from 'vue'
import { useTxData } from '@/features/explorer/use-tx-data'
import OrbitSkeleton from '../../loader/orbit-skeleton.vue'
import ChainError from '../chain-error.vue'
import TxRecord from '../tx-record.vue'
const props = defineProps<{ txid: string }>()
const data = useTxData(toRef(props, 'txid'), { rememberVisit: false })
</script>
<template>
  <OrbitSkeleton v-if="data.txLoading.value" :rows="4" />
  <ChainError v-else-if="data.errorMessage.value" :message="data.errorMessage.value" />
  <TxRecord v-else :data="data" detailed />
</template>
