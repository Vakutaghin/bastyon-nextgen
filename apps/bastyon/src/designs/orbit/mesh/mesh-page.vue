<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #title><TopicLink topic="mesh" /></template>
    <SC_MeshPage>
      <SC_MeshHead>
        <SC_MeshLead>{{ t('mesh.lead') }}</SC_MeshLead>
        <SC_MeshStatus v-if="availability.serial">
          <SC_MeshDot :state="status" />
          <span>{{ statusText }}</span>
        </SC_MeshStatus>
      </SC_MeshHead>

      <SC_MeshNote class="card" v-if="!availability.serial" role="note">{{
        t('mesh.desktopOnly')
      }}</SC_MeshNote>

      <template v-else>
        <!-- На компьютере радио и Reticulum работают через модуль: пока его нет,
             страница предлагает скачать его, и только. -->
        <MeshModuleSection page />
      </template>

      <MeshPrivacy />
      <MeshMap />
      <template v-if="availability.serial && meshModule.ready">
        <SC_MeshNetworks role="tablist" :aria-label="t('mesh.networks.label')">
          <SC_MeshNetwork
            v-for="n in networks"
            :key="n.id"
            type="button"
            role="tab"
            :active="network === n.id"
            :aria-selected="network === n.id"
            @click="select(n.id)"
          >
            <SC_MeshDot :state="n.status" />
            {{ n.label }}
            <span
              v-if="n.saved"
              :title="t('mesh.configured')"
              :aria-label="t('mesh.configured')"
              role="img"
              >&#10003;</span
            >
          </SC_MeshNetwork>
        </SC_MeshNetworks>

        <label v-if="backgroundEnabled !== null">
          <input
            type="checkbox"
            :checked="backgroundEnabled"
            :disabled="backgroundBusy"
            @click.prevent="updateBackground(!backgroundEnabled)"
          />
          {{ t('mesh.android.background') }}
        </label>
        <SC_MeshWarn v-if="backgroundError" role="status">{{
          t('mesh.android.backgroundError')
        }}</SC_MeshWarn>
        <SC_MeshWarn v-if="meshNotificationsDenied" role="status">{{
          t('mesh.android.denied')
        }}</SC_MeshWarn>
        <label v-if="savedRadio">
          <input v-model="autoConnect" type="checkbox" />
          {{ t('mesh.connect.auto', { name: targetLabel(savedRadio) }) }}
        </label>

        <template v-if="network === 'meshtastic'">
          <SC_MeshNote>{{ t('mesh.networks.meshtasticLead') }}</SC_MeshNote>
          <MtDeviceCard v-if="mt.status === 'connected'" />
          <MeshConnectPanel v-else key="meshtastic" network="meshtastic" />
          <template v-if="mt.status === 'connected'">
            <MtNodes />
            <MtChannels />
          </template>
        </template>

        <template v-else-if="network === 'reticulum'">
          <SC_MeshNote>{{ t('mesh.networks.reticulumLead') }}</SC_MeshNote>
          <RnsNodeCard />
          <template v-if="rns.status === 'running'">
            <RnsPeers />
            <RnsPropagation />
            <RnsNomad />
            <RnsNetwork />
          </template>
          <RnsNomad v-else-if="rns.offlineNomad" />
          <RnsInterfaces />
        </template>

        <template v-else>
          <SC_MeshNote>{{ t('mesh.networks.meshcoreLead') }}</SC_MeshNote>
          <MeshDeviceCard v-if="mc.status === 'connected'" />
          <MeshConnectPanel v-else key="meshcore" network="meshcore" />
          <template v-if="mc.status === 'connected'">
            <MeshContacts />
            <MeshChannels />
          </template>
        </template>
      </template>
    </SC_MeshPage>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>

<script setup lang="ts">
import MeshMap from '@/ui/mesh-map/panel.vue'
import MeshPrivacy from './mesh-privacy.vue'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import TopicLink from '../help/topic-link.vue'
import { useFeedPage } from '../feed/use-feed-page'
const { state, command, dialog } = useFeedPage(true)
import RnsInterfaces from './rns-interfaces.vue'
import RnsNetwork from './rns-network.vue'
import RnsNomad from './rns-nomad.vue'
import RnsNodeCard from './rns-node-card.vue'
import RnsPeers from './rns-peers.vue'
import RnsPropagation from './rns-propagation.vue'
import MeshChannels from './mesh-channels.vue'
import MeshConnectPanel from './mesh-connect-panel.vue'
import MeshContacts from './mesh-contacts.vue'
import MeshDeviceCard from './mesh-device-card.vue'
import MtChannels from './mt-channels.vue'
import MtDeviceCard from './mt-device-card.vue'
import MtNodes from './mt-nodes.vue'
import MeshModuleSection from '../settings/mesh-module-section.vue'
import {
  SC_MeshDot,
  SC_MeshWarn,
  SC_MeshHead,
  SC_MeshLead,
  SC_MeshNetwork,
  SC_MeshNetworks,
  SC_MeshNote,
  SC_MeshPage,
  SC_MeshStatus,
} from './mesh-page.styled'
import { targetLabel } from '@/mesh/radio/open-link'
import { useMeshNetworks } from '@/features/mesh/use-mesh-networks'
const {
  t,
  mt,
  mc,
  rns,
  savedRadio,
  autoConnect,
  backgroundEnabled,
  backgroundBusy,
  backgroundError,
  updateBackground,
  meshNotificationsDenied,
  meshModule,
  availability,
  network,
  select,
  networks,
  status,
  statusText,
} = useMeshNetworks()
</script>
