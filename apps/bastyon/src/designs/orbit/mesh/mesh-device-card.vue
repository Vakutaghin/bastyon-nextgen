<template>
  <SC_MeshCard v-if="self">
    <SC_MeshCardHead>
      <SC_MeshCardTitle>{{ self.name || t('mesh.device.unnamed') }}</SC_MeshCardTitle>
      <Button variant="soft" @click="disconnect">{{ t('mesh.device.disconnect') }}</Button>
    </SC_MeshCardHead>

    <SC_MeshProps>
      <dt>{{ t('mesh.device.connection') }}</dt>
      <dd>{{ transportText }} · {{ label }}</dd>
      <template v-if="device?.model">
        <dt>{{ t('mesh.device.model') }}</dt>
        <dd>{{ device.model }}</dd>
      </template>
      <template v-if="device?.version">
        <dt>{{ t('mesh.device.firmware') }}</dt>
        <dd>{{ device.version }}</dd>
      </template>
      <dt>{{ t('mesh.device.radio') }}</dt>
      <dd>
        {{
          t('mesh.device.radioValue', {
            freq: self.radioFreq,
            bw: self.radioBw,
            sf: self.radioSf,
            cr: self.radioCr,
          })
        }}
      </dd>
      <dt>{{ t('mesh.slots') }}</dt>
      <dd>{{ usedSlots }} / {{ device?.maxChannels ?? '?' }}</dd>
      <template v-if="battery">
        <dt>{{ t('mesh.device.battery') }}</dt>
        <dd>
          {{ t('mesh.device.batteryValue', { volts: (battery.millivolts / 1000).toFixed(2) }) }}
        </dd>
      </template>
      <dt>{{ t('mesh.device.key') }}</dt>
      <dd>
        <SC_MeshRow>
          <SC_MeshMono :title="self.publicKey">{{ self.publicKey.slice(0, 16) }}…</SC_MeshMono>
          <SC_MeshLinkButton type="button" @click="copyKey">
            {{ t('mesh.device.copyKey') }}
          </SC_MeshLinkButton>
        </SC_MeshRow>
      </dd>
    </SC_MeshProps>

    <McSettings />
    <SC_MeshForm @submit.prevent="saveName">
      <SC_MeshField>
        {{ t('mesh.device.name') }}
        <SC_MeshInput v-model="name" maxlength="31" autocomplete="off" />
      </SC_MeshField>
      <Button variant="soft" type="submit" :disabled="!nameChanged">{{
        t('mesh.device.rename')
      }}</Button>
    </SC_MeshForm>

    <SC_MeshRow>
      <Button variant="soft" @click="advert(false)">{{ t('mesh.device.advert') }}</Button>
      <Button variant="soft" @click="advert(true)">{{ t('mesh.device.advertFlood') }}</Button>
    </SC_MeshRow>
    <SC_MeshNote>{{ t('mesh.device.advertHint') }}</SC_MeshNote>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import McSettings from '@/ui/meshcore/settings.vue'
import Button from '../controls/orbit-button.vue'
import {
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshField,
  SC_MeshForm,
  SC_MeshInput,
  SC_MeshLinkButton,
  SC_MeshMono,
  SC_MeshNote,
  SC_MeshProps,
  SC_MeshRow,
} from './mesh-page.styled'
import { useMeshDeviceCard } from '@/features/mesh/use-mesh-device-card'
const {
  t,
  self,
  device,
  usedSlots,
  battery,
  label,
  transportText,
  name,
  nameChanged,
  saveName,
  advert,
  disconnect,
  copyKey,
} = useMeshDeviceCard()
</script>
