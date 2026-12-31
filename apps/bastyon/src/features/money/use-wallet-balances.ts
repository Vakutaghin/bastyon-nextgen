// Логика вкладки «Балансы»: загрузка балансов основного (getuserprofile→txunspent)
// и дополнительных (txunspent) кошельков, производные суммы/таблицы, добавление
// кошелька и переименование ярлыка. Вынесено из wallets-page.vue.
//
// walletListVersion — ручной триггер пересчёта localStorage-backed списков:
// bump'ается при добавлении кошелька и успешном rename, иначе доп-список/ярлыки
// не пересчитываются. Rename живёт здесь же (делит walletListVersion + currentAddress).
// Аудит крупных файлов 2026-08.
import { connectionState } from '@/helpers/api/direct-nodes/connection-state'
import { userErrorText } from '@/helpers/common/user-error'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  useAuthStore,
  getAdditionalWalletAddressesList,
  getLegacyWalletAddressesList,
  addOneWalletAddress,
  ensureDefaultAdditionalWallet,
  getWalletLabel,
  setWalletLabel,
} from '@/blockchain'
import { appToast } from '@/services/toast/app-toast'
import { getByPRC, getByPRCWithAuth } from '@/helpers/api/request'
import { rpcEndpoints } from '@nextgen/pocketnet/network'
import { formatPkoin } from '@/helpers/common/pkoin-formatter'
import type { GetUserProfileResponse } from '@/types/rpc-responses/user-get'
import { parseTxUnspentResponse } from './parse-tx-unspent'

function validBalance(value: unknown): number | null {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null
  const n = Number(value)
  return Number.isSafeInteger(n) && n >= 0 ? n : null
}

const MAX_ADDITIONAL_WALLETS = 20

export function useWalletBalances() {
  const { t } = useI18n()
  let confirmed: { amount: number; at: Date; address: string } | undefined
  const authStore = useAuthStore()

  const loading = ref(true)
  const error = ref<string | null>(null)
  const accountsWithBalances = ref<{ address: string; balance: number | null }[]>([])
  /** Прежние адреса кошелька (wallet-addresses.ts): видны, только если на них что-то есть. */
  const legacyBalances = ref<{ address: string; balance: number }[]>([])
  let generation = 0
  const incompleteLegacy = ref(false)
  const walletListVersion = ref(0)
  const addingWallet = ref(false)

  const currentAddress = computed(() => authStore.getUserAddress)
  const currentProfile = computed(() => authStore.getUserProfile)

  const additionalAddresses = computed<string[]>(() => {
    // Привязываемся к walletListVersion, чтобы пересчёт срабатывал при добавлении.
    void walletListVersion.value
    const cur = currentAddress.value
    return cur ? getAdditionalWalletAddressesList(cur) : []
  })

  const legacyAddresses = computed<string[]>(() => {
    void walletListVersion.value
    const cur = currentAddress.value
    return cur ? getLegacyWalletAddressesList(cur) : []
  })

  const allAddresses = computed<string[]>(() => {
    const cur = currentAddress.value
    return cur ? [cur].concat(additionalAddresses.value) : additionalAddresses.value
  })

  const canAddWallet = computed<boolean>(
    () => !!currentAddress.value && additionalAddresses.value.length < MAX_ADDITIONAL_WALLETS
  )

  // Все балансы здесь — в САТОШИ: `getuserprofile.balance` так и приходит,
  // `parseTxUnspentResponse` приводит txunspent к той же шкале (V5).
  const accountBalance = computed<number | null>(() => {
    // Свежезагруженный баланс приоритетнее профиля: `profile.balance` берётся
    // на момент логина и после перевода остаётся прежним (S47).
    const cur = currentAddress.value
    const row = accountsWithBalances.value.find((a) => a.address === cur)
    if (row) return row.balance
    if (connectionState.route === 'direct') return null
    const profile = currentProfile.value
    if (profile?.address && profile.address !== cur) return null
    return validBalance(profile?.balance)
  })

  // Кошелёк, баланс которого не загрузился, делает сумму неизвестной («—»),
  // а не заниженной: иначе недоступная нода выглядела бы как пропавшие деньги.
  const sumWalletsBalance = computed<number | null>(() => {
    const cur = currentAddress.value
    if (incompleteLegacy.value || !accountsWithBalances.value.length) return null
    let sum = 0
    for (const a of accountsWithBalances.value) {
      if (a.address === cur) continue
      if (a.balance == null) return null
      sum += a.balance
    }
    for (const a of legacyBalances.value) sum += a.balance
    return sum
  })

  const totalBalance = computed<number | null>(() => {
    const wallets = sumWalletsBalance.value
    if (wallets == null) return null
    const account = accountBalance.value
    return account == null ? null : account + wallets
  })

  const hasAddresses = computed<boolean>(() => !!currentAddress.value)

  const mainTableRows = computed(() => {
    const cur = currentAddress.value
    if (!cur) return []
    // Источник тот же, что и для карточки «Баланс аккаунта»: профиль или accountsWithBalances.
    return [{ address: cur, balance: accountBalance.value }]
  })

  const additionalTableRows = computed(() => {
    void walletListVersion.value // пересчёт после rename (мутирует localStorage)
    const cur = currentAddress.value
    const addrs = additionalAddresses.value
    const withBalances = accountsWithBalances.value
    const labelOf = (addr: string): string => (cur ? getWalletLabel(cur, addr) : '')
    if (withBalances.length === 0) {
      return addrs.map((addr) => ({
        address: addr,
        balance: null as number | null,
        label: labelOf(addr),
      }))
    }
    const rows = addrs.map((addr) => {
      const row = withBalances.find((a) => a.address === addr)
      return { address: addr, balance: row?.balance ?? null, label: labelOf(addr) }
    })
    for (const a of legacyBalances.value) {
      rows.push({
        address: a.address,
        balance: a.balance,
        label: labelOf(a.address) || t('wallet.legacyWalletLabel'),
      })
    }
    return rows
  })

  function formatBalance(bal: number | null | undefined): string {
    if (bal == null) return '—'
    return formatPkoin(bal, 8, false) + ' PKOIN'
  }

  /** Баланс адреса по txunspent, в сатоши; null — нода не ответила. */
  async function fetchBalanceTxUnspent(address: string): Promise<number | null> {
    try {
      const res = await getByPRC({
        method: rpcEndpoints.txUnspent,
        parameters: [[address], 1, 9999999],
        options: { auth: false },
      })
      return parseTxUnspentResponse(res)
    } catch (error) {
      if ((error as Error)?.name === 'NodeConsensusError') throw error
      return null
    }
  }

  async function loadBalances(): Promise<void> {
    const active = ++generation
    const mainAddr = currentAddress.value
    const previous = legacyAddresses.value
    const additional = additionalAddresses.value
    const addresses = mainAddr ? [mainAddr].concat(additional) : additional

    if (addresses.length === 0) {
      accountsWithBalances.value = []
      loading.value = false
      return
    }

    error.value = null
    loading.value = true
    const result: { address: string; balance: number | null }[] = []

    try {
      // Основной адрес (P): getuserprofile возвращает баланс — это надёжнее
      // и не требует обхода UTXO.
      if (mainAddr) {
        let mainBal: number | null = null
        if (connectionState.route !== 'direct')
          try {
            const request = {
              method: rpcEndpoints.getUserProfile,
              parameters: [[mainAddr]] as [string[]],
            }
            const response = authStore.isUserAuthenticated
              ? await getByPRCWithAuth(request)
              : await getByPRC({ ...request, options: { auth: false } })
            const data = (response as GetUserProfileResponse)?.data
            if (Array.isArray(data) && (response as GetUserProfileResponse)?.result !== 'error') {
              const owner =
                data.find((p) => p?.address === mainAddr) ??
                (data.length === 1 && !data[0]?.address ? data[0] : undefined)
              mainBal = validBalance(owner?.balance)
            }
          } catch {
            // игнорируем — подставим через txunspent ниже.
          }
        if (active !== generation) return
        // A proxy request may itself have switched to a single node.
        if (mainBal === null || connectionState.route === 'direct') {
          mainBal = await fetchBalanceTxUnspent(mainAddr)
        }
        if (active !== generation) return
        if (mainBal !== null) confirmed = { amount: mainBal, at: new Date(), address: mainAddr }
        result.push({ address: mainAddr, balance: mainBal })
      }

      // Дополнительные адреса (Z): только txunspent.
      // getuserprofile для них не отдаёт баланс — это не аккаунты.
      for (const addr of additional) {
        if (active !== generation) return
        const bal = await fetchBalanceTxUnspent(addr)
        result.push({ address: addr, balance: bal })
      }

      // Прежние адреса — только с монетами; не ответил — не показываем.
      const legacy: { address: string; balance: number }[] = []
      let incomplete = false
      for (const addr of previous) {
        if (active !== generation) return
        const bal = await fetchBalanceTxUnspent(addr)
        if (bal === null) incomplete = true
        if (bal) legacy.push({ address: addr, balance: bal })
      }
      if (active !== generation) return
      incompleteLegacy.value = incomplete
      legacyBalances.value = legacy

      accountsWithBalances.value = result
      // Ни один адрес не ответил — это недоступная сеть, а не нулевые балансы.
      if (result.every((r) => r.balance == null)) error.value = t('wallet.errorLoadBalances')
    } catch (e) {
      if (active !== generation) return
      if ((e as Error)?.name === 'NodeConsensusError') {
        const conflict = (e as { reason: string }).reason === 'conflict'
        error.value = t(conflict ? 'wallet.nodeConflict' : 'wallet.nodeSingle')
        if (confirmed && confirmed.address === mainAddr) {
          error.value +=
            ' ' +
            t('wallet.lastBalance', {
              amount: formatBalance(confirmed.amount),
              time: confirmed.at.toLocaleString(),
            })
        }
        legacyBalances.value = []
        incompleteLegacy.value = true
      } else error.value = userErrorText(e, t('wallet.errorLoadBalances'))
      accountsWithBalances.value = addresses.map((addr) => ({
        address: addr,
        balance: null,
      }))
    } finally {
      if (active === generation) loading.value = false
    }
  }

  async function onAddWallet(): Promise<void> {
    const cur = currentAddress.value
    if (!cur || !canAddWallet.value) return
    addingWallet.value = true
    error.value = null
    try {
      const privateKey = authStore.getKeyPair?.privateKey ?? undefined
      const result = await addOneWalletAddress(cur, privateKey)
      if (cur !== currentAddress.value) return
      if (result.success) {
        walletListVersion.value += 1
        await loadBalances()
      } else {
        error.value = result.error ?? t('wallet.errorAddWallet')
      }
    } finally {
      addingWallet.value = false
    }
  }

  /** onMounted-часть: досоздать дефолтные доп-кошельки и загрузить балансы. */
  async function initBalances(): Promise<void> {
    const cur = currentAddress.value
    if (cur) {
      // Доводит список до адресов прежнего приложения (и переносит адреса
      // другой деривации в прежние).
      const privateKey = authStore.getKeyPair?.privateKey ?? undefined
      await ensureDefaultAdditionalWallet(cur, privateKey)
      if (cur !== currentAddress.value) return
      walletListVersion.value += 1
    }
    await loadBalances()
  }

  // ── Переименование (ярлык) доп-кошелька — локально, без влияния на деривацию ──
  const renameOpen = ref(false)
  const renameAddress = ref('')
  const renameLabel = ref('')

  function openRename(address: string, currentLabel: string): void {
    renameAddress.value = address
    renameLabel.value = currentLabel || ''
    renameOpen.value = true
  }

  function closeRename(): void {
    renameOpen.value = false
    renameAddress.value = ''
    renameLabel.value = ''
  }

  function saveRename(): void {
    const cur = currentAddress.value
    if (!cur || !renameAddress.value) {
      closeRename()
      return
    }
    const res = setWalletLabel(cur, renameAddress.value, renameLabel.value)
    if (!res.success) {
      appToast.error({ message: t('wallet.renameFailed') })
      return // оставляем модалку открытой
    }
    walletListVersion.value++
    closeRename()
  }

  // Смена аккаунта при открытой модалке — закрываем, чтобы не применить ярлык
  // к чужому кошельку.
  watch(
    currentAddress,
    () => {
      generation++
      confirmed = undefined
      closeRename()
      accountsWithBalances.value = []
      legacyBalances.value = []
      incompleteLegacy.value = false
      error.value = null
      loading.value = !!currentAddress.value
    },
    { flush: 'sync' }
  )

  return {
    loading,
    error,
    addingWallet,
    currentAddress,
    allAddresses,
    canAddWallet,
    accountBalance,
    sumWalletsBalance,
    totalBalance,
    hasAddresses,
    mainTableRows,
    additionalTableRows,
    formatBalance,
    loadBalances,
    onAddWallet,
    initBalances,
    renameOpen,
    renameLabel,
    openRename,
    closeRename,
    saveRename,
  }
}
