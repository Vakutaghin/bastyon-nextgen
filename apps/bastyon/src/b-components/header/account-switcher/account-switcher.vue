<template>
  <Modal
    v-model:open="isOpen"
    :title="t('accounts.switchAccount')"
    :width="500"
    :centered="true"
    :closable="true"
    :mask-closable="true"
    :destroy-on-close="true"
    @cancel="handleCancel"
  >
    <SC_AccountSwitcher>
      <SC_AccountsLoading v-if="isLoading">
        <Spin>
          <template #indicator>
            <LoadingOutlined :style="ICON_PRIMARY_24" spin />
          </template>
        </Spin>
      </SC_AccountsLoading>

      <SC_EmptyState v-else-if="accounts.length === 0">
        <p>{{ t('accounts.noSavedAccounts') }}</p>
      </SC_EmptyState>

      <SC_AccountsList v-else>
        <SC_AccountItem
          v-for="account in accounts"
          :key="account.address"
          :active="account.address === currentAddress"
          @click="handleSelectAccount(account.address)"
        >
          <Avatar
            :src="account.avatar ?? undefined"
            :alt="account.name || accountInitial(account.address)"
            :fallback-text="account.name ?? undefined"
            :size="40"
            :verified="account.verified"
            :mark="account.mark"
          />
          <SC_AccountItemContent>
            <SC_AccountInfo>
              <SC_AccountName>
                {{ account.name || formatAddress(account.address) }}
              </SC_AccountName>

              <SC_AccountBalance v-if="account.balance !== null && account.balance !== undefined">
                {{ formatBalance(account.balance) }} PKOIN
              </SC_AccountBalance>

              <SC_AccountLoading v-else-if="account.loading">
                {{ t('accounts.loading') }}
              </SC_AccountLoading>
            </SC_AccountInfo>

            <SC_AccountBadge v-if="account.address === currentAddress">
              {{ t('accounts.current') }}
            </SC_AccountBadge>
          </SC_AccountItemContent>

          <SC_AccountActions>
            <SC_KeyIcon
              :title="t('accounts.showSeedPhrase')"
              @click.stop="handleShowMnemonic(account.address)"
            >
              <img :src="keyIcon" alt="" />
            </SC_KeyIcon>
            <SC_LogoutIcon
              :title="t('accounts.logout')"
              @click.stop="handleDeleteAccount(account.address)"
            >
              <LogoutOutlined />
            </SC_LogoutIcon>
          </SC_AccountActions>
        </SC_AccountItem>
      </SC_AccountsList>

      <SC_AddAccountSection>
        <Button type="primary" block :loading="addingAccount" @click="handleAddAccount">
          {{ t('accounts.addAccount') }}
        </Button>
      </SC_AddAccountSection>
    </SC_AccountSwitcher>

    <SignInModal
      v-model:open="signInModalOpen"
      @success="handleSignInSuccess"
      @cancel="handleSignInCancel"
      @open-register="handleOpenRegister"
    />

    <ConfirmDeleteModal
      v-model:open="confirmDeleteOpen"
      @confirm="handleConfirmDelete"
      @cancel="handleCancelDelete"
    />

    <ConfirmShowMnemonicModal
      v-model:open="confirmShowMnemonicOpen"
      @confirm="handleConfirmShowMnemonic"
      @cancel="handleCancelShowMnemonic"
    />

    <MnemonicModal
      v-model:open="mnemonicModalOpen"
      :mnemonic="mnemonic"
      :private-key-hex="privateKeyHex"
      @close="handleMnemonicModalClose"
    />
  </Modal>
</template>

<script setup lang="ts">
import { LogoutOutlined, LoadingOutlined } from '@/components/icons'
import Modal from '@/components/modal/modal.vue'
import Avatar from '@/components/avatar/avatar.vue'
import Button from '@/components/button/button.vue'
import Spin from '@/components/spin/spin.vue'
import { ICON_PRIMARY_24 } from '@/styles/icon-styles'
import SignInModal from '@/b-components/header/sign-in-modal/sign-in-modal.vue'
import MnemonicModal from '@/b-components/header/mnemonic-modal/mnemonic-modal.vue'
import ConfirmDeleteModal from './confirm-delete-modal.vue'
import ConfirmShowMnemonicModal from './confirm-show-mnemonic-modal.vue'
import keyIcon from './key-icon.svg?url'
import {
  SC_AccountSwitcher,
  SC_AccountsLoading,
  SC_EmptyState,
  SC_AccountsList,
  SC_AccountItem,
  SC_AccountInfo,
  SC_AccountName,
  SC_AccountBalance,
  SC_AccountLoading,
  SC_AccountBadge,
  SC_AddAccountSection,
  SC_AccountActions,
  SC_AccountItemContent,
  SC_KeyIcon,
  SC_LogoutIcon,
} from './styled'
import { useAccountSwitcher } from '@/features/auth/use-account-switcher'
const props = withDefaults(defineProps<{ open?: boolean }>(), { open: false })

const emit = defineEmits<{
  'update:open': [value: boolean]
  close: []
  /** «Зарегистрироваться» в окне входа: окно регистрации открывает шапка. */
  openRegister: []
}>()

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
} = useAccountSwitcher(props, emit)
</script>
