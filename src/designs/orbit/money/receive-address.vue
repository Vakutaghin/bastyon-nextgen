<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Check, Copy } from '@lucide/vue'
import { useReceiveAddress } from '@/features/money/use-receive-address'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Receive } from './wallet.styled'
const { t } = useI18n()
const {
  selectedReceiveAddress: address,
  qrDataUrl,
  showReceiveAddress,
  copied,
  copyFailed,
  copyAddress,
} = useReceiveAddress()
showReceiveAddress.value = true
</script>
<template>
  <SC_Receive v-if="address" data-testid="buy-address">
    <img v-if="qrDataUrl" :src="qrDataUrl" :alt="t('walletBuy.qrAlt')" />
    <div>
      <code data-testid="buy-address-value">{{ address }}</code>
      <OrbitButton variant="soft" data-testid="buy-address-copy" @click="copyAddress"
        ><Check v-if="copied" :size="17" /><Copy v-else :size="17" />{{
          t(copied ? 'walletBuy.copied' : 'walletBuy.copy')
        }}</OrbitButton
      >
      <small v-if="copyFailed" role="alert">{{ t('explorerShared.copyFailed') }}</small>
    </div>
  </SC_Receive>
</template>
