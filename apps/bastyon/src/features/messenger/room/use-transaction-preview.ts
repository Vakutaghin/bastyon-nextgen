import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useTransactionDetails } from '@/composables/use-block-explorer-queries'
import { shortenHash } from '@/features/explorer/format-explorer'
import { formatPkoinAmount } from '../lib/pkoin-transfer'
import { transactionTransfer } from '../lib/transaction-transfer'
import { useMessengerStore } from '../store'

export interface TransactionPreviewProps {
  txid: string
  url: string
  automatic: boolean
}

export function useTransactionPreview(props: TransactionPreviewProps) {
  const { t } = useI18n()
  const store = useMessengerStore()
  const router = useRouter()
  const requested = ref('')
  const txid = computed(() => (props.automatic || requested.value === props.txid ? props.txid : ''))
  // An empty ID disables the query, including for encrypted and mesh messages.
  const { data, isLoading, isError } = useTransactionDetails(txid)
  const tx = computed(() => {
    const list = data.value?.data
    return txid.value && Array.isArray(list)
      ? list.find((item) => item?.txid?.toLowerCase() === txid.value)
      : undefined
  })
  const transfer = computed(() => tx.value && transactionTransfer(tx.value))
  const title = computed(() =>
    t(transfer.value ? 'header.pendingKinds.transfer' : 'explorerPage.txTitle')
  )
  const shortId = computed(() => shortenHash(props.txid, 6, 4))
  const amount = computed(() =>
    transfer.value ? formatPkoinAmount(transfer.value.amount) + ' PKOIN' : ''
  )
  function participant(address: string) {
    const name = store.userProfiles[address]?.name
    const short = shortenHash(address, 6, 4)
    return name ? name + ' (' + short + ')' : short
  }
  const status = computed(() => {
    if (!txid.value) return ''
    if (isLoading.value) return t('explorerPage.loading')
    if (isError.value) return t('wallet.history.error')
    if (!tx.value) return t('explorerPage.txNotFound')
    return tx.value.height > 0 || tx.value.blockHash ? '' : t('header.awaitingConfirmation')
  })
  function load() {
    requested.value = props.txid
  }
  function open(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (store.isFullScreen) store.closeFullScreen()
    void router.push({ name: 'explorer-tx', params: { txid: props.txid } })
  }
  return { txid, title, shortId, transfer, amount, participant, status, load, open }
}
