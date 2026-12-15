// Поиск получателя по логину (debounce), выпадашка, чип выбранного логина и
// валидация введённого адреса. Владеет receiverAddress (его читает форма
// отправки). Вынесено из wallet-transfer.vue (аудит крупных файлов 2026-08).
import { ref, getCurrentScope, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { getByPRC } from '@/helpers/api/request'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import {
  validateAddress,
  FOREIGN_NETWORK_ERROR,
  INVALID_FORMAT_ERROR,
} from '@/blockchain/core/addresses'
const SEARCH_DEBOUNCE_MS = 300
const ADDRESS_PATTERN = /^[PZ][a-zA-Z0-9]{25,}$/

interface SearchUser {
  address: string
  name?: string
}

export function useReceiverSearch() {
  const { t } = useI18n()

  /** Итоговый адрес получателя (введён вручную или выбран из поиска). */
  const receiverAddress = ref('')
  const receiverSearchQuery = ref('')
  /** Имя аккаунта (логин), когда получатель выбран из поиска; при ручном
   *  изменении адреса сбрасывается. */
  const receiverLogin = ref<string | null>(null)
  const searchResults = ref<SearchUser[]>([])
  const searchLoading = ref(false)
  const showSearchDropdown = ref(false)
  const receiverAddressValidationError = ref<string | null>(null)
  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null

  const searchFailed = ref(false)
  const noResults = ref(false)
  let generation = 0
  function resetSearch() {
    generation++
    if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
    searchResults.value = []
    searchFailed.value = false
    noResults.value = false
    searchLoading.value = false
    showSearchDropdown.value = false
  }
  if (getCurrentScope()) onScopeDispose(resetSearch)

  async function searchUsers(q: string, request: number) {
    try {
      const res = await getByPRC({
        method: rpcEndpoints.searchUsers,
        parameters: [q, 'users', 0, 0, 10],
        options: { auth: false },
      })
      if (request !== generation) return
      const data = Array.isArray(res) ? res : (res as { data?: unknown[] })?.data
      if (!Array.isArray(data)) throw new Error('Invalid search response')
      searchResults.value = data.flatMap((u: unknown): SearchUser[] => {
        if (!u || typeof u !== 'object') return []
        const item = u as Record<string, unknown>
        const address = item.address || item.addr
        const name = item.name ?? item.username
        return typeof address === 'string' && address && address.trim() === address
          ? [{ address, name: typeof name === 'string' ? name : undefined }]
          : []
      })
      noResults.value = !searchResults.value.length
      showSearchDropdown.value = !noResults.value
    } catch {
      if (request === generation) searchFailed.value = true
    } finally {
      if (request === generation) searchLoading.value = false
    }
  }

  function onSearchInput() {
    resetSearch()
    const q = receiverSearchQuery.value.trim()
    receiverAddressValidationError.value = null
    receiverLogin.value = null
    receiverAddress.value = ''
    if (
      ADDRESS_PATTERN.test(q) ||
      (/^[a-zA-Z0-9]{32,90}$/.test(q) && validateAddress(q).error === FOREIGN_NETWORK_ERROR)
    ) {
      receiverAddress.value = q
      onReceiverBlur()
      return
    }
    if (q.length < 2) return
    searchLoading.value = true
    const request = generation
    searchDebounceTimer = setTimeout(() => searchUsers(q, request), SEARCH_DEBOUNCE_MS)
  }

  function selectReceiver(user: SearchUser): void {
    resetSearch()
    receiverAddress.value = user.address
    receiverLogin.value = user.name ?? null
    receiverSearchQuery.value = user.address
    onReceiverBlur()
  }

  function clearReceiverLink() {
    receiverSearchQuery.value = ''
    onSearchInput()
  }

  function onReceiverBlur() {
    const q = receiverAddress.value
    receiverAddressValidationError.value = null
    if (!q) return
    const result = validateAddress(q)
    if (!result.isValid) {
      // Тексты валидатора — служебные маркеры, пользователю показываем свои.
      if (result.error === FOREIGN_NETWORK_ERROR) {
        receiverAddressValidationError.value = t('wallet.errorForeignNetworkAddress')
      } else if (result.error === INVALID_FORMAT_ERROR) {
        receiverAddressValidationError.value = t('wallet.errorInvalidAddressFormat')
      } else {
        receiverAddressValidationError.value = result.error || t('wallet.errorInvalidAddress')
      }
    }
  }

  return {
    receiverAddress,
    receiverSearchQuery,
    receiverLogin,
    searchResults,
    searchLoading,
    searchFailed,
    noResults,
    showSearchDropdown,
    receiverAddressValidationError,
    onSearchInput,
    selectReceiver,
    clearReceiverLink,
    onReceiverBlur,
  }
}
