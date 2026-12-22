<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>{{ t('mesh.rns.node.title') }}</SC_MeshCardTitle>
      <Button variant="soft" v-if="status === 'running'" @click="rns.stop()">{{
        t('mesh.rns.node.stop')
      }}</Button>
      <Button v-else variant="primary" :busy="status === 'starting'" @click="start">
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
      <input v-model="autostart" type="checkbox" />
      {{ t('mesh.rns.node.autostart') }}
    </label>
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
