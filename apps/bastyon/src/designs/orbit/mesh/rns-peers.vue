<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>
        {{ t('mesh.rns.peers.title') }}
        <SC_MeshCount>{{ contacts.length }}</SC_MeshCount>
      </SC_MeshCardTitle>
    </SC_MeshCardHead>

    <SC_MeshNote v-if="contacts.length === 0">{{ empty }}</SC_MeshNote>
    <SC_MeshList v-else>
      <SC_MeshItem v-for="p in shown" :key="p.dest">
        <SC_MeshItemMain>
          <SC_MeshItemName>{{ p.name || p.dest.slice(0, 12) }}</SC_MeshItemName>
          <SC_MeshItemMeta :title="p.dest">LXMF · {{ describe(p) }}</SC_MeshItemMeta>
        </SC_MeshItemMain>
        <Button variant="primary" @click="writeToLxmf(p.dest, p.name)">
          {{ t('mesh.contacts.write') }}
        </Button>
      </SC_MeshItem>
    </SC_MeshList>
    <Button v-if="contacts.length > limit" @click="limit += 50">{{ t('mesh.morePeers') }}</Button>

    <SC_MeshSubtitle>{{ t('mesh.rns.peers.byAddress') }}</SC_MeshSubtitle>
    <SC_MeshNote>{{ t('mesh.rns.peers.byAddressHint') }}</SC_MeshNote>
    <SC_MeshForm @submit.prevent="writeByAddress">
      <SC_MeshField>
        <SC_MeshInput
          v-model="addressInput"
          :placeholder="t('mesh.rns.peers.addressPlaceholder')"
          autocomplete="off"
          spellcheck="false"
        />
      </SC_MeshField>
      <Button variant="soft" type="submit" :disabled="!addressValid">{{
        t('mesh.contacts.write')
      }}</Button>
    </SC_MeshForm>

    <SC_MeshSubtitle>{{ t('mesh.rns.paper.title') }}</SC_MeshSubtitle>
    <SC_MeshNote>{{ t('mesh.rns.paper.hint') }}</SC_MeshNote>
    <SC_MeshForm @submit.prevent="openPaper(paperInput)">
      <SC_MeshField>
        <SC_MeshInput
          v-model="paperInput"
          placeholder="lxm://…"
          autocomplete="off"
          spellcheck="false"
        />
      </SC_MeshField>
      <Button variant="soft" type="submit" :disabled="!paperValid">{{
        t('mesh.rns.paper.open')
      }}</Button>
      <Button variant="soft" @click="scanning = !scanning">{{ t('mesh.rns.paper.scan') }}</Button>
    </SC_MeshForm>
    <QrScanner v-if="scanning" @decoded="onScanned" />
  </SC_MeshCard>
</template>

<script setup lang="ts">
import Button from '../controls/orbit-button.vue'
import QrScanner from './qr-scanner.vue'
import {
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshCount,
  SC_MeshField,
  SC_MeshForm,
  SC_MeshInput,
  SC_MeshItem,
  SC_MeshItemMain,
  SC_MeshItemMeta,
  SC_MeshItemName,
  SC_MeshList,
  SC_MeshNote,
  SC_MeshSubtitle,
} from './mesh-page.styled'
import { useRnsPeers } from '@/features/mesh/use-rns-peers'
const {
  t,
  contacts,
  limit,
  empty,
  shown,
  describe,
  writeToLxmf,
  addressInput,
  addressValid,
  paperInput,
  paperValid,
  scanning,
  openPaper,
  onScanned,
  writeByAddress,
} = useRnsPeers()
</script>
