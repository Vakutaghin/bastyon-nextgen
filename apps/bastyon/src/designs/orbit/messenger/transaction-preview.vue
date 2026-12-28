<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ArrowUpRight, Coins } from '@lucide/vue'
import {
  useTransactionPreview,
  type TransactionPreviewProps,
} from '@/features/messenger/room/use-transaction-preview'
import OrbitButton from '../controls/orbit-button.vue'

const props = defineProps<TransactionPreviewProps>()
const { t } = useI18n()
const {
  txid: loadedId,
  title,
  shortId,
  transfer,
  amount,
  participant,
  status,
  load,
  open,
} = useTransactionPreview(props)
</script>

<template>
  <div class="embed tx-preview">
    <span><Coins :size="16" /> {{ title }}</span>
    <template v-if="transfer">
      <b>{{ amount }}</b>
      <div :title="transfer.from">
        {{ t('wallet.history.from', { addr: participant(transfer.from) }) }}
      </div>
      <div :title="transfer.to">
        {{ t('wallet.history.to', { addr: participant(transfer.to) }) }}
      </div>
    </template>
    <OrbitButton v-if="!loadedId" variant="soft" @click="load">{{
      t('chat.loadTransaction')
    }}</OrbitButton>
    <small v-if="status">{{ status }}</small>
    <footer>
      <small :title="props.txid">{{ shortId }}</small>
      <a :href="url" @click="open">{{ t('header.openTx') }} <ArrowUpRight :size="14" /></a>
    </footer>
  </div>
</template>
