<template>
  <SC_MeshCard v-if="self">
    <SC_MeshCardHead>
      <SC_MeshCardTitle>{{ self.longName || self.id }}</SC_MeshCardTitle>
      <Button variant="soft" @click="disconnect">{{ t('mesh.device.disconnect') }}</Button>
    </SC_MeshCardHead>

    <template v-if="regionUnset">
      <SC_MeshWarn>{{ t('mesh.mt.region.lead') }}</SC_MeshWarn>
    </template>

    <SC_MeshProps>
      <dt>{{ t('mesh.mt.device.id') }}</dt>
      <dd>
        <SC_MeshMono>{{ self.id }}</SC_MeshMono>
      </dd>
      <dt>{{ t('mesh.device.connection') }}</dt>
      <dd>{{ transportText }} · {{ label }}</dd>
      <template v-if="self.hwModelName">
        <dt>{{ t('mesh.device.model') }}</dt>
        <dd>{{ self.hwModelName }}</dd>
      </template>
      <template v-if="metadata?.firmwareVersion">
        <dt>{{ t('mesh.device.firmware') }}</dt>
        <dd>{{ metadata.firmwareVersion }}</dd>
      </template>
      <dt>{{ t('mesh.device.radio') }}</dt>
      <dd>{{ radioText }}</dd>
      <template v-if="batteryText">
        <dt>{{ t('mesh.device.battery') }}</dt>
        <dd>{{ batteryText }}</dd>
      </template>
      <dt>{{ t('mesh.device.key') }}</dt>
      <dd>
        <SC_MeshRow v-if="self.publicKey">
          <SC_MeshMono :title="self.publicKey">{{ self.publicKey.slice(0, 16) }}…</SC_MeshMono>
          <SC_MeshLinkButton
            type="button"
            @click="copy(self.publicKey, t('mesh.device.keyCopied'))"
          >
            {{ t('mesh.device.copyKey') }}
          </SC_MeshLinkButton>
        </SC_MeshRow>
        <template v-else>{{ t('mesh.mt.device.noKey') }}</template>
      </dd>
    </SC_MeshProps>

    <SC_MeshSubtitle>{{ t('mesh.mt.device.radioSettings') }}</SC_MeshSubtitle>
    <SC_MeshForm @submit.prevent="applyRadio">
      <SC_MeshField>
        {{ t('mesh.mt.device.region') }}
        <UiSelect
          v-model:value="region"
          :options="[
            ...(regionUnset
              ? [{ value: 0, label: t('mesh.mt.region.choose'), disabled: true }]
              : []),
            ...regions.map((r) => ({ value: r.code, label: r.label })),
          ]"
        />
      </SC_MeshField>
      <SC_MeshField>
        {{ t('mesh.mt.device.preset') }}
        <UiSelect
          v-model:value="preset"
          :options="MODEM_PRESETS.map((p) => ({ value: p.code, label: p.name }))"
        />
      </SC_MeshField>
      <Button variant="primary" type="submit" :disabled="!radioChanged" :busy="applying">
        {{ t('mesh.mt.device.apply') }}
      </Button>
    </SC_MeshForm>
    <SC_MeshNote>{{ t('mesh.mt.device.presetHint') }}</SC_MeshNote>

    <MtSettings />
    <SC_MeshSubtitle>{{ t('mesh.device.name') }}</SC_MeshSubtitle>
    <SC_MeshForm @submit.prevent="saveName">
      <SC_MeshField>
        {{ t('mesh.mt.device.longName') }}
        <SC_MeshInput v-model="longName" autocomplete="off" />
      </SC_MeshField>
      <SC_MeshFieldNarrow>
        {{ t('mesh.mt.device.shortName') }}
        <SC_MeshInput v-model="shortName" autocomplete="off" />
      </SC_MeshFieldNarrow>
      <Button variant="soft" type="submit" :disabled="!nameChanged">{{
        t('mesh.device.rename')
      }}</Button>
    </SC_MeshForm>
    <SC_MeshNote>{{ t('mesh.mt.device.nameHint') }}</SC_MeshNote>

    <SC_MeshWarn v-if="notice">
      {{ t('mesh.mt.device.notice', { text: notice }) }}
      <SC_MeshLinkButton type="button" @click="dismissNotice">
        {{ t('mesh.mt.device.dismiss') }}
      </SC_MeshLinkButton>
    </SC_MeshWarn>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import UiSelect from '@/ui/select'
import MtSettings from '@/ui/meshtastic/settings.vue'
import Button from '../controls/orbit-button.vue'
import {
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshField,
  SC_MeshFieldNarrow,
  SC_MeshForm,
  SC_MeshInput,
  SC_MeshLinkButton,
  SC_MeshMono,
  SC_MeshNote,
  SC_MeshProps,
  SC_MeshRow,
  SC_MeshSubtitle,
  SC_MeshWarn,
} from './mesh-page.styled'
import { useMtDeviceCard } from '@/features/mesh/use-mt-device-card'
const {
  MODEM_PRESETS,
  t,
  self,
  metadata,
  label,
  regionUnset,
  notice,
  copy,
  transportText,
  regions,
  radioText,
  batteryText,
  region,
  preset,
  radioChanged,
  applying,
  applyRadio,
  longName,
  shortName,
  nameChanged,
  saveName,
  disconnect,
  dismissNotice,
} = useMtDeviceCard()
</script>
