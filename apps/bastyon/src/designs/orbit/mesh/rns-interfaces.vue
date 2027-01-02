<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>{{ t('mesh.rns.ifaces.title') }}</SC_MeshCardTitle>
    </SC_MeshCardHead>

    <SC_MeshNote v-if="list.length === 0">{{ t('mesh.rns.ifaces.empty') }}</SC_MeshNote>
    <SC_MeshList v-else>
      <SC_MeshItem v-for="(i, index) in list" :key="index">
        <SC_MeshItemMain>
          <SC_MeshItemName>{{ title(i) }}</SC_MeshItemName>
          <SC_MeshItemMeta>{{ meta(i) }}</SC_MeshItemMeta>
        </SC_MeshItemMain>
        <Button variant="danger" @click="remove(index)">{{ t('mesh.channels.remove') }}</Button>
      </SC_MeshItem>
    </SC_MeshList>

    <label>
      <input :checked="hasLan" type="checkbox" @change="toggleLan" />
      {{ t('mesh.rns.ifaces.lan') }}
    </label>
    <SC_MeshNote>{{ t('mesh.rns.ifaces.lanHint') }}</SC_MeshNote>

    <SC_MeshField>
      TCP
      <UiSelect
        v-model:value="mode"
        @change="host = ''"
        aria-label="TCP"
        :options="[
          { value: 'tcp', label: t('mesh.rns.ifaces.hub') },
          { value: 'modem', label: t('mesh.rns.ifaces.modem') },
          { value: 'server', label: t('mesh.rns.ifaces.server') },
        ]"
      />
    </SC_MeshField>
    <SC_MeshNote v-if="tor">{{ t('mesh.blockedTor') }}</SC_MeshNote>
    <SC_MeshNote v-else-if="mode === 'server'">{{ t('mesh.rns.ifaces.serverHint') }}</SC_MeshNote>
    <SC_MeshNote v-else-if="mode === 'modem'">{{ t('mesh.rns.ifaces.modemHint') }}</SC_MeshNote>
    <SC_MeshNote v-else>{{ t('mesh.rns.ifaces.hubHint') }}</SC_MeshNote>
    <SC_MeshForm @submit.prevent="addEndpoint">
      <SC_MeshField>
        {{ mode === 'server' ? t('mesh.rns.ifaces.bind') : t('mesh.connect.host') }}
        <SC_MeshInput v-model="host" autocomplete="off" spellcheck="false" />
      </SC_MeshField>
      <SC_MeshFieldNarrow>
        {{ t('mesh.connect.port') }}
        <SC_MeshInput v-model="port" inputmode="numeric" autocomplete="off" />
      </SC_MeshFieldNarrow>
      <Button variant="soft" type="submit" :disabled="!endpointValid">{{
        mode === 'server' ? t('mesh.rns.ifaces.enable') : t('mesh.channels.add')
      }}</Button>
    </SC_MeshForm>

    <SC_MeshSubtitle>{{ t('mesh.rns.ifaces.rnode') }}</SC_MeshSubtitle>
    <SC_MeshNote v-if="!rnodeSupported">{{ t('mesh.rns.ifaces.rnodeWindows') }}</SC_MeshNote>
    <SC_MeshNote v-else>{{ t('mesh.rns.ifaces.rnodeHint') }}</SC_MeshNote>
    <SC_MeshForm v-if="rnodeSupported" @submit.prevent="addRnode">
      <SC_MeshField>
        {{ t('mesh.rns.ifaces.serialPort') }}
        <UiSelect
          v-model:value="rnodePort"
          @focus="loadPorts"
          :options="[
            { value: '', disabled: true, label: t('mesh.rns.ifaces.choosePort') },
            ...ports.map((p) => ({ value: p.path, label: portTitle(p) })),
          ]"
        />
      </SC_MeshField>
      <SC_MeshFieldNarrow>
        {{ t('mesh.rns.ifaces.frequency') }}
        <SC_MeshInput v-model="frequency" inputmode="decimal" autocomplete="off" />
      </SC_MeshFieldNarrow>
      <SC_MeshFieldNarrow>
        {{ t('mesh.rns.ifaces.bandwidth') }}
        <SC_MeshInput v-model="bandwidth" inputmode="numeric" autocomplete="off" />
      </SC_MeshFieldNarrow>
      <SC_MeshFieldNarrow>
        SF
        <SC_MeshInput v-model="sf" inputmode="numeric" autocomplete="off" />
      </SC_MeshFieldNarrow>
      <SC_MeshFieldNarrow>
        CR
        <SC_MeshInput v-model="cr" inputmode="numeric" autocomplete="off" />
      </SC_MeshFieldNarrow>
      <SC_MeshFieldNarrow>
        {{ t('mesh.rns.ifaces.txPower') }}
        <SC_MeshInput v-model="txPower" inputmode="numeric" autocomplete="off" />
      </SC_MeshFieldNarrow>
      <Button variant="soft" type="submit" :disabled="!rnodeValid">{{
        t('mesh.channels.add')
      }}</Button>
    </SC_MeshForm>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import UiSelect from '@/ui/select'
import Button from '../controls/orbit-button.vue'
import {
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshField,
  SC_MeshFieldNarrow,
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
import { useRnsInterfaces } from '@/features/mesh/use-rns-interfaces'
const {
  portTitle,
  t,
  list,
  hasLan,
  title,
  meta,
  remove,
  toggleLan,
  mode,
  tor,
  host,
  port,
  endpointValid,
  addEndpoint,
  rnodeSupported,
  ports,
  rnodePort,
  frequency,
  bandwidth,
  sf,
  cr,
  txPower,
  loadPorts,
  rnodeValid,
  addRnode,
} = useRnsInterfaces()
</script>
