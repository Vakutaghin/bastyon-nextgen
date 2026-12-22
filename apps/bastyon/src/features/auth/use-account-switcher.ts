import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { formatPkoin } from '@/helpers/common/pkoin-formatter'
import type { Address } from '@/blockchain/types/addresses'
import type { AccountDisplayInfo } from './account-types'
import { loadAccounts as loadAccountsHelper } from './helpers/load-accounts'
import { loadAccountMnemonic } from '@/features/settings/load-account-mnemonic'
import { useAppLockStore } from '@/stores/app-lock-store'
export function useAccountSwitcher(
  props: { open?: boolean },
  emit: { (e: 'update:open', value: boolean): void; (e: 'close'): void; (e: 'openRegister'): void }
) {
  const { t } = useI18n()

  const authStore = useAuthStore()

  const accounts = ref<AccountDisplayInfo[]>([])
  const isLoading = ref(false)
  const signInModalOpen = ref(false)
  const addingAccount = ref(false)
  const confirmDeleteOpen = ref(false)
  const confirmShowMnemonicOpen = ref(false)
  const mnemonicModalOpen = ref(false)
  const mnemonic = ref('')
  const privateKeyHex = ref('')
  const selectedAccountAddress = ref<Address | null>(null)

  const isOpen = computed<boolean>({
    get: () => props.open ?? false,
    set: (value) => emit('update:open', value),
  })

  const currentAddress = computed<Address | null>(() => authStore.getUserAddress)

  async function loadAccounts(): Promise<void> {
    // Показываем спиннер, пока идёт расшифровка/дозагрузка профилей (getuserprofile).
    // Без флага окно на время await выглядело пустым («нет аккаунтов»).
    isLoading.value = true
    try {
      accounts.value = await loadAccountsHelper({
        accountsInfo: authStore.getAccountsInfo(),
        currentAddress: authStore.getUserAddress,
        currentUserProfile: authStore.getUserProfile,
      })
    } finally {
      isLoading.value = false
    }
  }

  function formatAddress(address: Address): string {
    if (!address) return t('accounts.user')
    return address.substring(0, 8) + '...'
  }

  function accountInitial(address: Address): string {
    if (!address) return 'U'
    return address.charAt(0).toUpperCase()
  }

  function formatBalance(balance: number | null | undefined): string {
    return formatPkoin(balance, 2, false)
  }

  async function handleSelectAccount(address: Address): Promise<void> {
    if (addingAccount.value || address === currentAddress.value) return

    addingAccount.value = true
    try {
      const result = await authStore.switchAccount(address)
      if (result.success) handleCancel()
    } catch (error) {
      console.error('Failed to switch account:', error)
    } finally {
      addingAccount.value = false
    }
  }

  function handleAddAccount(): void {
    signInModalOpen.value = true
  }

  function handleSignInSuccess(): void {
    signInModalOpen.value = false
    loadAccounts()
  }

  function handleSignInCancel(): void {
    signInModalOpen.value = false
  }

  function handleOpenRegister(): void {
    signInModalOpen.value = false
    emit('openRegister')
    handleCancel()
  }

  function handleCancel(): void {
    emit('close')
    emit('update:open', false)
  }

  function handleShowMnemonic(address: Address): void {
    selectedAccountAddress.value = address
    confirmShowMnemonicOpen.value = true
  }

  async function handleConfirmShowMnemonic(): Promise<void> {
    confirmShowMnemonicOpen.value = false

    const address = selectedAccountAddress.value
    if (!address) {
      console.error('Failed to load mnemonic: No account address selected')
      return
    }
    // С замком приложения фразу показывают только тому, кто знает код.
    if (!(await useAppLockStore().confirm())) return

    try {
      const { mnemonic: m, privateKeyHex: pk } = await loadAccountMnemonic(address)
      if (!props.open || selectedAccountAddress.value !== address || useAppLockStore().locked)
        return
      mnemonic.value = m
      privateKeyHex.value = pk
      mnemonicModalOpen.value = true
    } catch (error) {
      console.error('Failed to load mnemonic:', error)
    }
  }

  function handleCancelShowMnemonic(): void {
    confirmShowMnemonicOpen.value = false
    selectedAccountAddress.value = null
  }

  function handleMnemonicModalClose(): void {
    mnemonicModalOpen.value = false
    mnemonic.value = ''
    privateKeyHex.value = ''
    selectedAccountAddress.value = null
  }

  function handleDeleteAccount(address: Address): void {
    selectedAccountAddress.value = address
    confirmDeleteOpen.value = true
  }

  async function handleConfirmDelete(): Promise<void> {
    confirmDeleteOpen.value = false

    try {
      const address = selectedAccountAddress.value
      if (!address) throw new Error('No account address selected')

      const success = await authStore.removeAccount(address)
      if (!success) throw new Error('Failed to remove account')

      await loadAccounts()
      // Если аккаунтов не осталось — закрываем модалку.
      if (accounts.value.length === 0) handleCancel()
    } catch (error) {
      console.error('Failed to remove account:', error)
    }
  }

  function handleCancelDelete(): void {
    confirmDeleteOpen.value = false
    selectedAccountAddress.value = null
  }

  watch(
    () => props.open,
    (newValue) => {
      if (newValue) loadAccounts()
      else handleMnemonicModalClose()
    }
  )

  onMounted(() => {
    if (props.open) loadAccounts()
  })
  return {
    t,
    accounts,
    isLoading,
    signInModalOpen,
    addingAccount,
    confirmDeleteOpen,
    confirmShowMnemonicOpen,
    mnemonicModalOpen,
    mnemonic,
    privateKeyHex,
    isOpen,
    currentAddress,
    formatAddress,
    accountInitial,
    formatBalance,
    handleSelectAccount,
    handleAddAccount,
    handleSignInSuccess,
    handleSignInCancel,
    handleOpenRegister,
    handleCancel,
    handleShowMnemonic,
    handleConfirmShowMnemonic,
    handleCancelShowMnemonic,
    handleMnemonicModalClose,
    handleDeleteAccount,
    handleConfirmDelete,
    handleCancelDelete,
  }
}
