<template>
  <Modal
    v-model:open="isOpen"
    :width="600"
    :centered="true"
    :closable="true"
    :mask-closable="false"
    :destroy-on-close="true"
    @cancel="handleClose"
  >
    <template #title>
      <SC_TitleRow>
        <SafetyOutlined :style="ICON_PRIMARY_24" />
        <span>{{ t('auth.saveSeedTitle') }}</span>
      </SC_TitleRow>
    </template>
    <SC_MnemonicModalContent>
      <SC_WarningBox>
        <SC_WarningTitle>⚠️ {{ t('auth.important') }}</SC_WarningTitle>
        <SC_WarningText>
          {{ t('auth.saveSeedWarning') }}
          <strong> {{ t('auth.neverShare') }}</strong>
        </SC_WarningText>
      </SC_WarningBox>

      <SC_EquivalenceNote v-if="hasMnemonic && hasPrivateKey">
        {{ t('auth.equivalenceNote') }}
      </SC_EquivalenceNote>

      <SC_MnemonicBox v-if="hasMnemonic">
        <SC_PrivateKeyLabel>{{ t('auth.seedPhrase') }}</SC_PrivateKeyLabel>
        <SC_MnemonicText>
          {{ formattedMnemonic }}
        </SC_MnemonicText>
        <SC_CopyIconBtn type="button" :title="t('auth.copySeed')" @click="copyMnemonic">
          <CopyOutlined />
        </SC_CopyIconBtn>
      </SC_MnemonicBox>

      <SC_PrivateKeyBox v-if="hasPrivateKey">
        <SC_PrivateKeyLabel>{{ t('auth.privateKeyHex') }}</SC_PrivateKeyLabel>
        <SC_PrivateKeyText>
          {{ displayPrivateKeyHex }}
        </SC_PrivateKeyText>
        <SC_CopyIconBtn type="button" :title="t('auth.copyKey')" @click="copyPrivateKey">
          <CopyOutlined />
        </SC_CopyIconBtn>
      </SC_PrivateKeyBox>
    </SC_MnemonicModalContent>

    <template #footer>
      <Button type="primary" @click="handleOk"> {{ t('auth.gotIt') }} </Button>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal/modal.vue'
import Button from '@/components/button/button.vue'
import { SafetyOutlined, CopyOutlined } from '@/components/icons'
import { ICON_PRIMARY_24 } from '@/styles/icon-styles'
import {
  SC_TitleRow,
  SC_MnemonicModalContent,
  SC_WarningBox,
  SC_WarningTitle,
  SC_WarningText,
  SC_EquivalenceNote,
  SC_MnemonicBox,
  SC_MnemonicText,
  SC_PrivateKeyBox,
  SC_PrivateKeyLabel,
  SC_PrivateKeyText,
  SC_CopyIconBtn,
} from './styled'
import { useMnemonic } from '@/features/auth/use-mnemonic'
const props = withDefaults(
  defineProps<{
    open?: boolean
    /** Сид-фраза (12 слов). Есть только при входе/регистрации по мнемонике. */
    mnemonic?: string
    /** Приватный ключ в hex. Передаётся, если нет сид-фразы (вход по ключу). Иначе вычисляется из сид-фразы. */
    privateKeyHex?: string
  }>(),
  { open: false, mnemonic: '', privateKeyHex: '' }
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  close: []
}>()

const {
  t,
  isOpen,
  formattedMnemonic,
  displayPrivateKeyHex,
  hasMnemonic,
  hasPrivateKey,
  copyMnemonic,
  copyPrivateKey,
  handleClose,
  handleOk,
} = useMnemonic(props, emit)
</script>
