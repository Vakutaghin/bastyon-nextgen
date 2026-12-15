<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>{{ t('mesh.channels.title') }}</SC_MeshCardTitle>
    </SC_MeshCardHead>

    <SC_MeshNote v-if="channels.length === 0">{{ t('mesh.channels.empty') }}</SC_MeshNote>
    <SC_MeshList v-else>
      <SC_MeshItem v-for="c in channels" :key="c.id">
        <SC_MeshItemMain>
          <SC_MeshItemName>{{ c.name || t('mesh.channels.unnamed') }}</SC_MeshItemName>
          <SC_MeshItemMeta>{{ t(`mesh.channels.kind.${c.kind}`) }}</SC_MeshItemMeta>
        </SC_MeshItemMain>
        <SC_MeshItemActions>
          <Button variant="primary" @click="openChannel(c)">
            {{ t('mesh.channels.open') }}
          </Button>
          <Button variant="soft" v-if="c.kind === 'private'" @click="copyKey(c.secret)">
            {{ t('mesh.channels.copyKey') }}
          </Button>
          <Button variant="danger" @click="confirmRemove(c)">{{
            t('mesh.channels.remove')
          }}</Button>
        </SC_MeshItemActions>
      </SC_MeshItem>
    </SC_MeshList>

    <SC_MeshSubtitle>{{ t('mesh.channels.addHashtag') }}</SC_MeshSubtitle>
    <SC_MeshNote>{{ t('mesh.channels.hashtagHint') }}</SC_MeshNote>
    <SC_MeshForm @submit.prevent="addHashtag">
      <SC_MeshField>
        <SC_MeshInput
          v-model="hashtag"
          :placeholder="t('mesh.channels.hashtagPlaceholder')"
          autocomplete="off"
        />
      </SC_MeshField>
      <Button variant="soft" type="submit" :disabled="!hashtagValid">{{
        t('mesh.channels.add')
      }}</Button>
    </SC_MeshForm>

    <SC_MeshSubtitle>{{ t('mesh.channels.addPrivate') }}</SC_MeshSubtitle>
    <SC_MeshNote>{{ t('mesh.channels.privateHint') }}</SC_MeshNote>
    <SC_MeshForm @submit.prevent="addPrivate">
      <SC_MeshField>
        {{ t('mesh.channels.name') }}
        <SC_MeshInput v-model="privateName" maxlength="31" autocomplete="off" />
      </SC_MeshField>
      <SC_MeshField>
        {{ t('mesh.channels.key') }}
        <SC_MeshInput
          v-model="privateKey"
          :placeholder="t('mesh.channels.keyPlaceholder')"
          autocomplete="off"
          spellcheck="false"
        />
      </SC_MeshField>
      <Button variant="soft" type="submit" :disabled="!privateValid">{{
        t('mesh.channels.add')
      }}</Button>
    </SC_MeshForm>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import Button from '../controls/orbit-button.vue'
import {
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
import { useMeshChannels } from '@/features/mesh/use-mesh-channels'
const {
  t,
  channels,
  openChannel,
  hashtag,
  privateName,
  privateKey,
  hashtagValid,
  privateValid,
  addHashtag,
  addPrivate,
  copyKey,
  confirmRemove,
} = useMeshChannels()
</script>
