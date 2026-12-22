<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>{{ t('mesh.channels.title') }}</SC_MeshCardTitle>
    </SC_MeshCardHead>

    <SC_MeshNote v-if="channels.length === 0">{{ t('mesh.channels.empty') }}</SC_MeshNote>
    <SC_MeshList v-else>
      <SC_MeshItem v-for="c in channels" :key="c.index">
        <SC_MeshItemMain>
          <SC_MeshItemName>
            {{ c.name }}
            <SC_MeshBadge v-if="c.role === 'primary'">{{
              t('mesh.mt.channels.primary')
            }}</SC_MeshBadge>
          </SC_MeshItemName>
          <SC_MeshItemMeta>{{ kindText(c) }}</SC_MeshItemMeta>
        </SC_MeshItemMain>
        <SC_MeshItemActions>
          <Button variant="primary" @click="openMtChannel(c)">
            {{ t('mesh.channels.open') }}
          </Button>
          <Button variant="soft" @click="share(c)">{{ t('mesh.mt.channels.share') }}</Button>
          <Button v-if="c.role !== 'primary'" variant="danger" @click="confirmRemove(c)">
            {{ t('mesh.channels.remove') }}
          </Button>
        </SC_MeshItemActions>
      </SC_MeshItem>
    </SC_MeshList>

    <SC_MeshSubtitle>{{ t('mesh.channels.addPrivate') }}</SC_MeshSubtitle>
    <SC_MeshNote>{{ t('mesh.mt.channels.privateHint') }}</SC_MeshNote>
    <SC_MeshForm @submit.prevent="create">
      <SC_MeshField>
        {{ t('mesh.channels.name') }}
        <SC_MeshInput
          v-model="name"
          :placeholder="t('mesh.mt.channels.namePlaceholder')"
          autocomplete="off"
        />
      </SC_MeshField>
      <Button variant="soft" type="submit" :disabled="!nameValid">{{
        t('mesh.mt.channels.create')
      }}</Button>
    </SC_MeshForm>

    <SC_MeshSubtitle>{{ t('mesh.mt.channels.addLink') }}</SC_MeshSubtitle>
    <SC_MeshNote>{{ t('mesh.mt.channels.linkHint') }}</SC_MeshNote>
    <SC_MeshForm @submit.prevent="addFromLink">
      <SC_MeshField>
        <SC_MeshInput
          v-model="link"
          placeholder="https://meshtastic.org/e/#…"
          autocomplete="off"
          spellcheck="false"
        />
      </SC_MeshField>
      <Button variant="soft" type="submit" :disabled="!linkValid">{{
        t('mesh.channels.add')
      }}</Button>
    </SC_MeshForm>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import Button from '../controls/orbit-button.vue'
import {
  SC_MeshBadge,
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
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
} from './mesh-page.styled'
import { useMtChannels } from '@/features/mesh/use-mt-channels'
const {
  t,
  channels,
  openMtChannel,
  kindText,
  share,
  name,
  nameValid,
  create,
  link,
  linkValid,
  addFromLink,
  confirmRemove,
} = useMtChannels()
</script>
