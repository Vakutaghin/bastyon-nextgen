import type { Transaction } from '@/types/rpc-responses/get-transactions'
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAddressInfo } from '@/composables/use-block-explorer-queries'
import { fetchAddressTxPage, startAddressTxCursor } from '@/helpers/explorer/address-transactions'
import {
  getExplorerRpcConfig,
  getExplorerPreferredNode,
} from '@/composables/use-explorer-preferred-node'
import {
  formatExplorerNumber as formatNumber,
  formatExplorerPkoin,
} from '@/features/explorer/format-explorer'
import { labelForTxType } from '@/features/explorer/tx-type-labels'
import { recordVisit } from '@/features/explorer/use-search-history'
import { useDocumentTitle } from '@/composables/use-document-title'

export function useAddress(p: { address: string }) {
  const { t } = useI18n()

  // Технический placeholder (em-dash) — не локализуется.
  const EM_DASH = '—'

  const addressRef = computed(() => p.address ?? '')

  useDocumentTitle(() => {
    const addr = p.address ?? ''
    if (!addr) return t('explorerPage.addressBreadcrumb')
    const short = addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr
    return t('explorerPage.addressShareTitle', { address: short })
  })

  const {
    data: infoResp,
    isLoading: infoLoading,
    error: infoError,
    refetch: refreshInfo,
  } = useAddressInfo(addressRef)

  // Постраничная выдача getaddresstransactions: верхний блок + сколько пропустить
  // (helpers/explorer/address-transactions). Дедуп по txid — на всякий случай.
  const TX_PAGE_SIZE = 25
  const txList = ref<Transaction[]>([])
  const txLoading = ref(false)
  const txError = ref<unknown>(null)
  const hasMoreTx = ref(true)
  let txCursor = startAddressTxCursor()
  /** Номер запроса: ответ по прошлому адресу не должен долиться к новому (S65). */
  let txRequestId = 0

  async function loadTxPage(reset = false) {
    if (!reset && txLoading.value) return
    if (reset) {
      txList.value = []
      txCursor = startAddressTxCursor()
      hasMoreTx.value = true
    }
    if (!hasMoreTx.value || !addressRef.value) return
    const requestId = ++txRequestId
    const requestedAddress = addressRef.value
    txLoading.value = true
    txError.value = null
    try {
      const page = await fetchAddressTxPage(
        requestedAddress,
        txCursor,
        { pageSize: TX_PAGE_SIZE },
        getExplorerRpcConfig()
      )

      // Пока ходили в ноду, пользователь мог открыть другой адрес (S65).
      if (requestId !== txRequestId || requestedAddress !== addressRef.value) return

      const seen = new Set(txList.value.map((t) => t.txid))
      for (const tx of page.txs) {
        if (seen.has(tx.txid)) continue
        seen.add(tx.txid)
        txList.value.push(tx)
      }
      txCursor = page.cursor
      hasMoreTx.value = page.cursor.hasMore
    } catch (e) {
      if (requestId !== txRequestId) return
      txError.value = e
    } finally {
      if (requestId === txRequestId) txLoading.value = false
    }
  }

  // Перезагрузка при смене адреса (включая первый монтаж).
  watch([addressRef, getExplorerPreferredNode], () => loadTxPage(true), { immediate: true })

  // Регистрируем визит при смене address-параметра. Локально валидный pkoin-address
  // (формат P...base58) — пишем сразу, не дожидаясь сетевого ответа.
  watch(
    addressRef,
    (a) => {
      if (a) recordVisit(a, 'address')
    },
    { immediate: true }
  )

  const info = computed(() => infoResp.value?.data)

  const balanceLabel = computed(() => {
    const b = info.value?.balance
    if (b === undefined || b === null) return EM_DASH
    return `${formatExplorerPkoin(b)} PKOIN`
  })

  const lastChangeLabel = computed(() => {
    const lc = info.value?.lastChange
    if (lc === undefined || lc === null || lc === -1) return EM_DASH
    return t('explorerPage.lastChangeAtBlock', { height: formatNumber(lc) })
  })

  function typeLabel(type: number): string {
    return labelForTxType(type)
  }

  // Live тикер
  const now = ref(Math.floor(Date.now() / 1000))
  let tickHandle: number | null = null
  onMounted(() => {
    tickHandle = window.setInterval(() => {
      now.value = Math.floor(Date.now() / 1000)
    }, 1000)
  })
  onBeforeUnmount(() => {
    txRequestId++
    if (tickHandle !== null) window.clearInterval(tickHandle)
  })

  return {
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
    infoError,
    refreshInfo,
  }
}
