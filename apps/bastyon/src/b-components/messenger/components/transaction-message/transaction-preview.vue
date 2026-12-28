<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  useTransactionPreview,
  type TransactionPreviewProps,
} from '@/features/messenger/room/use-transaction-preview'
import {
  SC_Card,
  SC_Amount,
  SC_Caption,
  SC_Footer,
  SC_Txid,
  SC_ExplorerLink,
  SC_Load,
} from './styled'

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
  <SC_Card>
    <SC_Caption>{{ title }}</SC_Caption>
    <template v-if="transfer">
      <SC_Amount>{{ amount }}</SC_Amount>
      <span :title="transfer.from">{{
        t('wallet.history.from', { addr: participant(transfer.from) })
      }}</span>
      <span :title="transfer.to">{{
        t('wallet.history.to', { addr: participant(transfer.to) })
      }}</span>
    </template>
    <SC_Load v-if="!loadedId" type="button" @click.stop="load">{{
      t('chat.loadTransaction')
    }}</SC_Load>
    <small v-if="status">{{ status }}</small>
    <SC_Footer>
      <SC_Txid :title="props.txid">{{ shortId }}</SC_Txid>
      <SC_ExplorerLink :href="url" @click="open">{{ t('header.openTx') }}</SC_ExplorerLink>
    </SC_Footer>
  </SC_Card>
</template>
