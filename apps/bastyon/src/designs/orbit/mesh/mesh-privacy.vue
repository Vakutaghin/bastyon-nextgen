<script setup lang="ts">
import UiSelect from '@/ui/select'
import { useMeshPrivacy } from '@/features/mesh/use-mesh-privacy'
import Button from '../controls/orbit-button.vue'
import {
  SC_MeshCard,
  SC_MeshDetails,
  SC_MeshSubtitle,
  SC_MeshNote,
  SC_MeshForm,
  SC_MeshField,
  SC_MeshInput,
  SC_MeshItemMain,
  SC_MeshList,
  SC_MeshItem,
  SC_MeshItemMeta,
  SC_MeshItemName,
} from './mesh-page.styled'
const {
  t,
  store,
  routes,
  policy,
  knownOnly,
  set,
  address,
  valid,
  recipients,
  filtered,
  open,
  net,
  nets,
  day,
  query,
} = useMeshPrivacy()
</script>
<template>
  <SC_MeshCard data-testid="mesh-privacy">
    <SC_MeshDetails class="privacy">
      <summary>{{ t('mesh.route.privacy') }}</summary>
      <SC_MeshSubtitle>{{ t('mesh.route.recipients') }} ({{ recipients.length }})</SC_MeshSubtitle>
      <template v-if="recipients.length">
        <SC_MeshForm @submit.prevent>
          <SC_MeshField
            >{{ t('mesh.route.person') }}<SC_MeshInput v-model="query" type="search"
          /></SC_MeshField>
          <SC_MeshField
            >{{ t('mesh.networks.label')
            }}<UiSelect
              v-model:value="net"
              :options="[
                { value: '', label: t('mesh.route.allNets') },
                ...nets.map((value) => ({ value, label: t('mesh.networks.' + value) })),
              ]"
          /></SC_MeshField>
          <SC_MeshField
            >{{ t('mesh.route.date') }}<SC_MeshInput v-model="day" type="date"
          /></SC_MeshField>
        </SC_MeshForm>
        <SC_MeshNote v-if="!filtered.length">{{ t('mesh.route.empty') }}</SC_MeshNote>
        <SC_MeshList v-else>
          <SC_MeshItem v-for="c in filtered" :key="c.contact + c.net">
            <SC_MeshItemMain>
              <SC_MeshItemName
                >{{ c.name ? c.name + ' - ' : '' }}
                {{ t('mesh.networks.' + c.net) }}</SC_MeshItemName
              >
              <SC_MeshItemMeta>{{ c.contact }}</SC_MeshItemMeta>
              <SC_MeshItemMeta v-if="c.dest">{{ c.dest }}</SC_MeshItemMeta>
              <SC_MeshItemMeta>{{ t('mesh.route.' + c.kind) }} - {{ c.when }}</SC_MeshItemMeta>
            </SC_MeshItemMain>
            <Button v-if="c.room" @click="open(c.room)">{{ t('mesh.route.chat') }}</Button>
          </SC_MeshItem>
        </SC_MeshList>
      </template>
      <template v-if="store.meshPermissions.length">
        <SC_MeshSubtitle>{{ t('mesh.route.permissions') }}</SC_MeshSubtitle>
        <SC_MeshList>
          <SC_MeshItem v-for="p in store.meshPermissions" :key="p.room + p.net">
            <SC_MeshItemMain
              >{{ t('mesh.networks.' + p.net)
              }}<SC_MeshItemMeta>{{ p.contact }}</SC_MeshItemMeta></SC_MeshItemMain
            >
            <Button @click="store.cancelMeshReply(p.room, p.net)">{{
              t('messenger.cancel')
            }}</Button>
          </SC_MeshItem>
        </SC_MeshList>
      </template>
      <SC_MeshSubtitle>LXMF</SC_MeshSubtitle>
      <label><input type="checkbox" v-model="knownOnly" /> {{ t('mesh.route.knownOnly') }}</label>
      <SC_MeshNote>{{ t('mesh.route.knownHint') }}</SC_MeshNote>
      <SC_MeshForm @submit.prevent>
        <SC_MeshField
          >{{ t('mesh.rns.peers.addressPlaceholder')
          }}<SC_MeshInput v-model="address" spellcheck="false" autocomplete="off"
        /></SC_MeshField>
        <Button
          :disabled="!valid || routes.blockedDest(address.trim())"
          @click="set(address, 'allow')"
          >{{ t('mesh.route.allow') }}</Button
        >
        <Button
          :disabled="!valid || routes.blockedDest(address.trim())"
          @click="set(address, 'block')"
          >{{ t('messenger.blockUser') }}</Button
        >
      </SC_MeshForm>
      <SC_MeshList v-if="policy.rules.length">
        <SC_MeshItem v-for="rule in policy.rules" :key="rule.dest">
          <SC_MeshItemMain>
            <SC_MeshItemName>{{
              t(rule.rule === 'block' ? 'mesh.route.blocked' : 'mesh.route.allowed')
            }}</SC_MeshItemName>
            <SC_MeshItemMeta>{{ rule.dest }}</SC_MeshItemMeta>
            <SC_MeshItemMeta v-if="rule.contact">{{ rule.contact }}</SC_MeshItemMeta>
          </SC_MeshItemMain>
          <Button @click="set(rule.dest, null)">{{
            t(rule.rule === 'block' ? 'messenger.unblockUser' : 'mesh.contacts.remove')
          }}</Button>
        </SC_MeshItem>
      </SC_MeshList>
    </SC_MeshDetails>
    <SC_MeshNote role="alert" v-if="routes.unsaved">{{ t('mesh.route.unsaved') }}</SC_MeshNote>
  </SC_MeshCard>
</template>
