import { shortenHash } from '@/features/explorer/format-explorer'
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { fetchAddressTxPage, startAddressTxCursor } from '@/helpers/explorer/address-transactions'
import { useI18n } from 'vue-i18n'
import {
  useAuthStore,
  getAdditionalWalletAddressesList,
  getLegacyWalletAddressesList,
} from '@/blockchain'
import { useUserProfiles } from '@/composables/use-user-profile'
import {
  formatTimeAgo as formatRelTime,
  formatDateTimeExact as formatAbsTime,
} from '@/helpers/common/date-formatter'
import type { Transaction } from '@/types/rpc-responses/get-transactions'
import {
  classifyWalletTx,
  WALLET_HISTORY_TX_TYPES,
  TX_TYPE,
  type WalletTxDirection,
  type WalletTxSemantic,
} from './classify-tx'
export interface HistoryRow {
  tx: Transaction
  direction: WalletTxDirection
  amount: number
  counterparties: string[]
  semantic: WalletTxSemantic
}

const TX_PAGE_SIZE = 30
/**
 * Строк за одно нажатие. Нода отдаёт и комментарии без монет — их история
 * пропускает, и страница бывает пустой: тогда сразу просим следующую.
 */
const MIN_NEW_ROWS = 10
/** Потолок запросов за одно нажатие, чтобы не листать всю историю разом. */
const MAX_PAGES_PER_LOAD = 5

export function useWalletHistory(payoutsOnly = false) {
  const { t } = useI18n()
  const authStore = useAuthStore()

  const rows = ref<HistoryRow[]>([])
  const loading = ref(false)
  const error = ref(false)

  // Резолв адреса контрагента в ник (батч getuserprofile + Vue Query кэш).
  const uniqueCounterparties = computed<string[]>(() => {
    const set = new Set<string>()
    for (const row of rows.value) {
      const first = row.counterparties[0]
      if (first) set.add(first)
    }
    return [...set]
  })
  const { data: counterpartyProfiles } = useUserProfiles(uniqueCounterparties, true)
  const profileNameByAddress = computed<Record<string, string>>(() => {
    const map: Record<string, string> = {}
    for (const p of counterpartyProfiles.value ?? []) {
      if (p?.address && p.name) map[p.address] = p.name
    }
    return map
  })
  const hasMore = ref(true)
  let cursor = startAddressTxCursor()
  /** Номер загрузки: ответ для прежнего аккаунта не должен долиться к новому. */
  let generation = 0

  const mainAddress = computed<string>(() => authStore.getUserAddress ?? '')

  /** Множество всех моих адресов (основной + дополнительные) для определения «своих». */
  const mine = computed<ReadonlySet<string>>(() => {
    const cur = mainAddress.value
    if (!cur) return new Set<string>()
    return new Set([
      cur,
      ...getAdditionalWalletAddressesList(cur),
      ...getLegacyWalletAddressesList(cur),
    ])
  })

  /** «от …» / «на …»; у наград и буста контрагента нет — строка не выводится. */
  function counterpartyLabel(row: HistoryRow): string {
    const first = row.counterparties[0]
    if (!first) return ''
    // Ник, если профиль уже подгрузился; иначе укороченный адрес.
    const display = profileNameByAddress.value[first] || shortenHash(first)
    const extra = row.counterparties.length - 1
    const base =
      row.direction === 'in'
        ? t('wallet.history.from', { addr: display })
        : t('wallet.history.to', { addr: display })
    return extra > 0 ? `${base} +${extra}` : base
  }

  async function loadPage(reset = false): Promise<void> {
    if (reset) {
      generation++
      rows.value = []
      cursor = startAddressTxCursor()
      hasMore.value = true
      error.value = false
      loading.value = false
    }
    const addr = mainAddress.value
    if (!addr || !hasMore.value || loading.value) return
    const current = generation
    loading.value = true
    error.value = false
    try {
      const m = mine.value
      let added = 0
      for (let i = 0; i < MAX_PAGES_PER_LOAD && cursor.hasMore && added < MIN_NEW_ROWS; i++) {
        // Нода — общая для приложения, а не закреплённая в настройках эксплорера:
        // та настройка обещает «на остальное приложение не влияет» (S7).
        const page = await fetchAddressTxPage(addr, cursor, {
          pageSize: TX_PAGE_SIZE,
          types: payoutsOnly ? [TX_TYPE.transfer] : WALLET_HISTORY_TX_TYPES,
        })
        // Пока ходили в ноду, сменился аккаунт — его история уже грузится заново.
        if (current !== generation) return
        cursor = page.cursor
        const seen = new Set(rows.value.map((r) => r.tx.txid))
        for (const tx of page.txs) {
          if (seen.has(tx.txid)) continue
          seen.add(tx.txid)
          const c = classifyWalletTx(tx, m)
          // В истории показываем только реальные движения монет (получено/отправлено).
          if (c.direction === 'change') continue
          if (
            payoutsOnly &&
            (c.direction !== 'in' || c.semantic !== 'monetization' || !(c.amount > 0))
          )
            continue
          rows.value.push({
            tx,
            direction: c.direction,
            amount: c.amount,
            counterparties: c.counterparties,
            semantic: c.semantic,
          })
          added++
        }
      }
      hasMore.value = cursor.hasMore
    } catch {
      if (current === generation) error.value = true
    } finally {
      if (current === generation) loading.value = false
    }
  }

  // Live тикер для относительного времени.
  const now = ref(Math.floor(Date.now() / 1000))
  let tickHandle: number | null = null

  onMounted(() => {
    loadPage(true)
    tickHandle = window.setInterval(() => {
      now.value = Math.floor(Date.now() / 1000)
    }, 1000)
  })

  onBeforeUnmount(() => {
    generation++
    if (tickHandle !== null) window.clearInterval(tickHandle)
  })

  watch(mainAddress, () => loadPage(true))

  // Сумма только по известным выходам кошелька. В одной выплате бывает много адресатов.
  const loadedSatoshis = computed(() =>
    rows.value.reduce((sum, row) => sum + Math.round(row.amount * 1e8), 0)
  )
  // fetchAddressTxPage уже упорядочивает операции по позиции в цепочке.
  const latestPayout = computed(() => (payoutsOnly ? rows.value[0] : undefined))
  return {
    latestPayout,
    loadedSatoshis,
    t,
    rows,
    loading,
    error,
    hasMore,
    loadPage,
    counterpartyLabel,
    now,
    formatAbsTime,
    formatRelTime,
  }
}
