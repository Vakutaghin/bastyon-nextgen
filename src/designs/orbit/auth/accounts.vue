<script setup lang="ts">
import { KeyRound, LogOut, UserPlus } from '@lucide/vue'
import { useAccountSwitcher } from '@/features/auth/use-account-switcher'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import AccountSummary from '../controls/account-summary.vue'
import SignIn from './sign-in.vue'
import Backup from './backup.vue'
import { SC_Auth } from './styled'
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [value: boolean]; close: []; openRegister: [] }>()
const {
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
  currentAddress,
  formatAddress,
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
} = useAccountSwitcher(props, emit)
</script>
<template>
  <OrbitDialog
    placement="form"
    :open="open"
    :title="t('accounts.switchAccount')"
    :persistent="addingAccount"
    @update:open="handleCancel"
  >
    <SC_Auth>
      <p role="status" v-if="isLoading">{{ t('accounts.loading') }}</p>
      <p v-else-if="!accounts.length">{{ t('accounts.noSavedAccounts') }}</p>
      <template v-else>
        <div v-for="account in accounts" :key="account.address" class="account">
          <button
            type="button"
            :aria-current="account.address === currentAddress || undefined"
            :disabled="addingAccount"
            @click="handleSelectAccount(account.address)"
          >
            <AccountSummary
              :title="account.name || formatAddress(account.address)"
              :image="account.avatar"
              :mark="account.mark || (account.verified ? 'verified' : null)"
            >
              <template #detail>
                <small v-if="account.address === currentAddress">{{ t('accounts.current') }}</small>
                <small v-if="account.balance != null"
                  >{{ formatBalance(account.balance) }} PKOIN</small
                >
                <small v-else-if="account.loading">{{ t('accounts.loading') }}</small>
              </template>
            </AccountSummary>
          </button>
          <OrbitButton
            variant="ghost"
            :disabled="addingAccount"
            :icon-label="t('accounts.showSeedPhrase')"
            @click="handleShowMnemonic(account.address)"
            ><KeyRound :size="18"
          /></OrbitButton>
          <OrbitButton
            variant="ghost"
            :disabled="addingAccount"
            :icon-label="t('accounts.logout')"
            @click="handleDeleteAccount(account.address)"
            ><LogOut :size="18"
          /></OrbitButton>
        </div>
      </template>
      <OrbitButton :busy="addingAccount" @click="handleAddAccount"
        ><UserPlus :size="18" />{{ t('accounts.addAccount') }}</OrbitButton
      >
    </SC_Auth></OrbitDialog
  >
  <SignIn
    v-model:open="signInModalOpen"
    @success="handleSignInSuccess"
    @cancel="handleSignInCancel"
    @open-register="handleOpenRegister"
  />
  <OrbitDialog
    placement="form"
    :open="confirmShowMnemonicOpen"
    :title="t('accounts.showSeedPhraseConfirm')"
    @update:open="handleCancelShowMnemonic"
  >
    <SC_Auth>
      <p role="alert">
        <strong>{{ t('accounts.warning') }}</strong> {{ t('accounts.seedPhraseWarningText') }}
      </p>
      <p>{{ t('accounts.showSeedPhraseQuestion') }}</p>
    </SC_Auth>
    <template #actions
      ><OrbitButton variant="soft" @click="handleCancelShowMnemonic">{{
        t('accounts.no')
      }}</OrbitButton
      ><OrbitButton @click="handleConfirmShowMnemonic">{{
        t('accounts.yesShow')
      }}</OrbitButton></template
    >
  </OrbitDialog>
  <Backup
    v-model:open="mnemonicModalOpen"
    :mnemonic="mnemonic"
    :private-key-hex="privateKeyHex"
    @close="handleMnemonicModalClose"
  />
  <OrbitDialog
    placement="form"
    :open="confirmDeleteOpen"
    :title="t('accounts.logoutConfirm')"
    @update:open="handleCancelDelete"
  >
    <p>{{ t('accounts.logoutQuestion') }}</p>
    <template #actions
      ><OrbitButton variant="soft" @click="handleCancelDelete">{{ t('accounts.no') }}</OrbitButton
      ><OrbitButton variant="danger" @click="handleConfirmDelete">{{
        t('accounts.yesLogout')
      }}</OrbitButton></template
    >
  </OrbitDialog>
</template>
