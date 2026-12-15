<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useIpfsModule } from '@/features/ipfs/use-ipfs-module'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import { SC_Stream } from '../feed/styled'
const { t } = useI18n()
const {
  ipfs,
  pinEndpoint,
  pinKey,
  pinSaving,
  onSavePin,
  onClearPin,
  title,
  progressLine,
  progressPct,
  pinFailed,
} = useIpfsModule()
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="title"
    :persistent="ipfs.modalPhase === 'progress' || pinSaving"
    @update:open="ipfs.closeModal()"
  >
    <SC_Stream v-if="ipfs.modalPhase === 'pin-config'">
      <p>{{ t('header.ipfsPinConfigContent') }}</p>
      <strong v-if="ipfs.pinServiceConfigured">{{ t('header.ipfsPinConfigured') }}</strong>
      <OrbitField
        v-model="pinEndpoint"
        type="url"
        :label="t('header.ipfsPinEndpointPlaceholder')"
        autocomplete="off"
        spellcheck="false"
      />
      <OrbitField
        v-model="pinKey"
        type="password"
        :label="t('header.ipfsPinKeyPlaceholder')"
        autocomplete="new-password"
      />
      <p v-if="pinFailed" role="alert">{{ t('header.ipfsError') }}</p>
    </SC_Stream>
    <SC_Stream v-else-if="ipfs.modalPhase === 'progress'">
      <span role="status">{{ progressLine }}</span>
      <progress :value="progressPct" max="100" :aria-label="title" />
    </SC_Stream>
    <p v-else-if="ipfs.modalPhase === 'consent'">{{ t('header.ipfsConsentContent') }}</p>
    <p v-else>
      {{
        t(
          ipfs.modalPhase === 'tor-blocked'
            ? 'header.ipfsTorBlockedContent'
            : 'header.ipfsDesktopOnlyContent'
        )
      }}
    </p>
    <template #actions>
      <template v-if="ipfs.modalPhase === 'pin-config'">
        <OrbitButton
          v-if="ipfs.pinServiceConfigured"
          variant="danger"
          :disabled="pinSaving"
          @click="onClearPin"
          >{{ t('header.ipfsPinClearBtn') }}</OrbitButton
        >
        <OrbitButton
          :busy="pinSaving"
          :disabled="!pinEndpoint.trim() || !pinKey.trim()"
          @click="onSavePin"
          >{{ t('header.ipfsPinSaveBtn') }}</OrbitButton
        >
      </template>
      <template v-else-if="ipfs.modalPhase === 'progress'">
        <OrbitButton
          v-if="ipfs.status === 'installing'"
          variant="ghost"
          @click="ipfs.abortInstall()"
          >{{ t('header.ipfsAbortInstall') }}</OrbitButton
        >
        <OrbitButton @click="ipfs.cancelInstall()">{{ t('header.ipfsCancel') }}</OrbitButton>
      </template>
      <template v-else-if="ipfs.modalPhase === 'consent'">
        <OrbitButton variant="ghost" @click="ipfs.choosePublic()">{{
          t('header.ipfsConsentPublic')
        }}</OrbitButton>
        <OrbitButton @click="ipfs.chooseInstall()">{{
          t('header.ipfsConsentInstall')
        }}</OrbitButton>
      </template>
      <OrbitButton v-else @click="ipfs.closeModal()">{{ t('header.ipfsOk') }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
