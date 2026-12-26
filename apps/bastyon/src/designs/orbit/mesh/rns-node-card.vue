<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>{{ t('mesh.rns.node.title') }}</SC_MeshCardTitle>
      <Button
        variant="soft"
        v-if="status === 'running' || rns.stopFailed"
        :disabled="status === 'stopping'"
        @click="rns.stop()"
        >{{ t('mesh.rns.node.stop') }}</Button
      >
      <Button
        v-else
        :disabled="status === 'stopping'"
        variant="primary"
        :busy="status === 'starting'"
        @click="start"
      >
        {{ t('mesh.rns.node.start') }}
      </Button>
    </SC_MeshCardHead>

    <SC_MeshNote>{{ t('mesh.rns.node.lead') }}</SC_MeshNote>
    <SC_MeshWarn v-if="tor">{{ t('mesh.rns.node.torNote') }}</SC_MeshWarn>
    <SC_MeshError v-if="errorText" role="alert">{{ errorText }}</SC_MeshError>

    <SC_MeshProps v-if="status === 'running' && address">
      <dt>{{ t('mesh.rns.node.address') }}</dt>
      <dd>
        <SC_MeshRow>
          <SC_MeshMono :title="address">{{ address }}</SC_MeshMono>
          <SC_MeshLinkButton type="button" @click="copy(address, t('mesh.rns.node.addressCopied'))">
            {{ t('mesh.device.copyKey') }}
          </SC_MeshLinkButton>
        </SC_MeshRow>
      </dd>
      <dt>{{ t('mesh.rns.node.interfaces') }}</dt>
      <dd>{{ interfacesText }}</dd>
    </SC_MeshProps>

    <SC_MeshForm @submit.prevent="saveName">
      <SC_MeshField>
        {{ t('mesh.rns.node.name') }}
        <SC_MeshInput v-model="name" maxlength="64" autocomplete="off" />
      </SC_MeshField>
      <Button variant="soft" type="submit" :disabled="!nameChanged">{{
        t('mesh.device.rename')
      }}</Button>
      <Button variant="soft" v-if="status === 'running'" @click="announce">
        {{ t('mesh.rns.node.announce') }}
      </Button>
    </SC_MeshForm>
    <SC_MeshNote>{{ t('mesh.rns.node.announceHint') }}</SC_MeshNote>

    <label>
      <input v-model="autostart" type="checkbox" :disabled="status === 'stopping'" />
      {{ t('mesh.rns.node.autostart') }}
    </label>
    <SC_MeshNote>{{ t('mesh.rns.node.oneDevice') }}</SC_MeshNote>
    <SC_MeshError v-if="rns.unsaved" role="alert">{{ t('mesh.rns.node.unsaved') }}</SC_MeshError>
    <SC_MeshError v-if="rns.stopFailed" role="alert">{{
      t('mesh.errors.rns_stop_failed')
    }}</SC_MeshError>
    <SC_MeshRow v-if="(autostart && status === 'running') || rns.unsaved">
      <SC_MeshLinkButton type="button" :disabled="status === 'stopping'" @click="rns.relinquish()">
        {{ t('mesh.rns.node.relinquish') }}
      </SC_MeshLinkButton>
    </SC_MeshRow>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import Button from '../controls/orbit-button.vue'
import {
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshError,
  SC_MeshField,
  SC_MeshForm,
  SC_MeshInput,
  SC_MeshLinkButton,
  SC_MeshMono,
  SC_MeshNote,
  SC_MeshProps,
  SC_MeshRow,
  SC_MeshWarn,
} from './mesh-page.styled'
import { useRnsNodeCard } from '@/features/mesh/use-rns-node-card'
const {
  t,
  rns,
  status,
  address,
  copy,
  tor,
  errorText,
  interfacesText,
  start,
  name,
  nameChanged,
  saveName,
  announce,
  autostart,
} = useRnsNodeCard()
</script>
