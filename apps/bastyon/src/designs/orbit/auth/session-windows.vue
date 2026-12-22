<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Hourglass } from '@lucide/vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import SignIn from './sign-in.vue'
import Register from './register.vue'
import Backup from './backup.vue'
import Accounts from './accounts.vue'
import { SC_Auth } from './styled'
import { useSession } from './use-session'

const { t } = useI18n()
const {
  signInModalOpen,
  registerModalOpen,
  accountSwitcherOpen,
  confirmSignOutOpen,
  mnemonicModalOpen,
  mnemonic,
  privateKeyHex,
  validationModalOpen,
  welcomeModalOpen,
  pendingNickname,
  handleConfirmSignOut,
  handleCancelSignOut,
  handleWelcomeClose,
  handleSignInCancel,
  handleSignInSuccess,
  handleOpenSignIn,
  handleOpenRegister,
  handleRegisterValidation,
  handleRegisterCancel,
  handleMnemonicModalClose,
  handleAccountSwitcherClose,
  handleAccountSwitcherRegister,
} = useSession()!
const step = ref(1)
const welcome = computed(() => {
  if (step.value === 2)
    return { title: t('auth.welcome.step2Title'), desc: t('auth.welcome.step2Desc') }
  if (step.value === 3)
    return { title: t('auth.welcome.step3Title'), desc: t('auth.welcome.step3Desc') }
  return {
    title: pendingNickname.value
      ? t('auth.welcome.step1Titlenamed', { name: pendingNickname.value })
      : t('auth.welcome.step1Title'),
    desc: t('auth.welcome.step1Desc'),
  }
})
function finishWelcome() {
  handleWelcomeClose()
  step.value = 1
}
</script>
<template>
  <SignIn
    v-model:open="signInModalOpen"
    @success="handleSignInSuccess"
    @cancel="handleSignInCancel"
    @open-register="handleOpenRegister"
  />
  <Register
    v-model:open="registerModalOpen"
    @validation="handleRegisterValidation"
    @cancel="handleRegisterCancel"
    @open-sign-in="handleOpenSignIn"
  />
  <Accounts
    v-model:open="accountSwitcherOpen"
    @close="handleAccountSwitcherClose"
    @open-register="handleAccountSwitcherRegister"
  />
  <Backup
    v-model:open="mnemonicModalOpen"
    :mnemonic="mnemonic"
    :private-key-hex="privateKeyHex"
    @close="handleMnemonicModalClose"
  />
  <OrbitDialog
    placement="form"
    v-model:open="validationModalOpen"
    :title="t('accountMsg.validationTitle')"
  >
    <SC_Auth
      ><Hourglass :size="24" />
      <p role="status">{{ t('accountMsg.validationMessage') }}</p>
      <small>{{ t('auth.validationInfo') }}</small></SC_Auth
    >
  </OrbitDialog>
  <OrbitDialog
    placement="form"
    :open="confirmSignOutOpen"
    :title="t('auth.signOutTitle')"
    @update:open="handleCancelSignOut"
  >
    <p>{{ t('auth.signOutConfirm') }}</p>
    <template #actions
      ><OrbitButton variant="soft" @click="handleCancelSignOut">{{ t('auth.no') }}</OrbitButton
      ><OrbitButton variant="danger" @click="handleConfirmSignOut">{{
        t('auth.yesSignOut')
      }}</OrbitButton></template
    >
  </OrbitDialog>
  <OrbitDialog
    placement="form"
    :open="welcomeModalOpen"
    :title="t('auth.welcome.title')"
    @update:open="finishWelcome"
  >
    <SC_Auth>
      <small>{{ step }} / 3</small>
      <h3>{{ welcome.title }}</h3>
      <p>{{ welcome.desc }}</p>
    </SC_Auth>
    <template #actions>
      <OrbitButton v-if="step < 3" variant="ghost" @click="finishWelcome">{{
        t('auth.welcome.skip')
      }}</OrbitButton>
      <OrbitButton v-if="step > 1" variant="soft" @click="step--">{{
        t('auth.welcome.back')
      }}</OrbitButton>
      <OrbitButton v-if="step < 3" @click="step++">{{ t('auth.welcome.next') }}</OrbitButton>
      <OrbitButton v-else @click="finishWelcome">{{ t('auth.welcome.finish') }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
