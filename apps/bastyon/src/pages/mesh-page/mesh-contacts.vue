<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>
        {{ t('mesh.contacts.title') }}
        <SC_MeshCount>{{ contacts.length }}</SC_MeshCount>
      </SC_MeshCardTitle>
    </SC_MeshCardHead>

    <McTools v-slot="{ scan }"><QrScanner @decoded="scan" /></McTools>
    <SC_MeshWarn v-if="contactsFull">{{ t('mesh.contacts.full') }}</SC_MeshWarn>
    <SC_MeshNote v-if="contacts.length === 0">{{ t('mesh.contacts.empty') }}</SC_MeshNote>

    <SC_MeshList v-else>
      <SC_MeshItem v-for="c in contacts" :key="c.publicKey">
        <SC_MeshItemMain>
          <SC_MeshItemName>{{ c.name || c.publicKey.slice(0, 8) }}</SC_MeshItemName>
          <SC_MeshItemMeta>{{ describe(c) }}</SC_MeshItemMeta>
        </SC_MeshItemMain>
        <SC_MeshItemActions>
          <template v-if="c.type === ADV_TYPE.ROOM">
            <Button v-if="rooms[c.publicKey]" size="small" type="primary" @click="openRoom(c)">
              {{ t('mesh.contacts.openRoom') }}
            </Button>
            <Button v-else size="small" type="primary" @click="startLogin(c)">
              {{ t('mesh.contacts.login') }}
            </Button>
          </template>
          <Button v-else-if="canWrite(c)" size="small" type="primary" @click="writeTo(c)">
            {{ t('mesh.contacts.write') }}
          </Button>
          <Button size="small" danger @click="confirmRemove(c)">{{
            t('mesh.contacts.remove')
          }}</Button>
        </SC_MeshItemActions>
      </SC_MeshItem>
    </SC_MeshList>

    <template v-if="loginTarget">
      <SC_MeshSubtitle>
        {{
          t('mesh.contacts.loginTitle', {
            name: loginTarget.name || loginTarget.publicKey.slice(0, 8),
          })
        }}
      </SC_MeshSubtitle>
      <SC_MeshNote>{{ t('mesh.contacts.loginHint') }}</SC_MeshNote>
      <SC_MeshForm @submit.prevent="login">
        <SC_MeshField>
          {{ t('mesh.contacts.password') }}
          <SC_MeshInput v-model="password" type="password" maxlength="15" autocomplete="off" />
        </SC_MeshField>
        <Button type="primary" html-type="submit" :loading="loggingIn">
          {{ t('mesh.contacts.login') }}
        </Button>
        <Button @click="loginTarget = null">{{ t('messenger.cancel') }}</Button>
      </SC_MeshForm>
    </template>

    <template v-if="discovered.length > 0">
      <SC_MeshSubtitle>{{ t('mesh.contacts.discovered') }}</SC_MeshSubtitle>
      <SC_MeshNote>{{ t('mesh.contacts.discoveredHint') }}</SC_MeshNote>
      <SC_MeshList>
        <SC_MeshItem v-for="c in discovered" :key="c.publicKey">
          <SC_MeshItemMain>
            <SC_MeshItemName>{{ c.name || c.publicKey.slice(0, 8) }}</SC_MeshItemName>
            <SC_MeshItemMeta>{{ kindText(c.type) }}</SC_MeshItemMeta>
          </SC_MeshItemMain>
          <Button size="small" @click="add(c)">{{ t('mesh.contacts.add') }}</Button>
        </SC_MeshItem>
      </SC_MeshList>
    </template>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import McTools from '@/ui/meshcore/tools.vue'
import QrScanner from '@/b-components/qr-scanner/qr-scanner.vue'
import Button from '@/components/button'
import {
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshCount,
  SC_MeshField,
  SC_MeshForm,
  SC_MeshInput,
  SC_MeshItem,
  SC_MeshItemActions,
  SC_MeshItemMain,
  SC_MeshItemMeta,
  SC_MeshItemName,
  SC_MeshList,
  SC_MeshNote,
  SC_MeshSubtitle,
  SC_MeshWarn,
} from './mesh-page.styled'
import { useMeshContacts } from '@/features/mesh/use-mesh-contacts'
const {
  ADV_TYPE,
  t,
  contacts,
  discovered,
  contactsFull,
  rooms,
  writeTo,
  openRoom,
  loginTarget,
  password,
  loggingIn,
  startLogin,
  login,
  kindText,
  canWrite,
  describe,
  confirmRemove,
  add,
} = useMeshContacts()
</script>
