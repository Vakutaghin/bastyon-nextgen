<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>
        {{ t('mesh.rns.nomad.title') }}
        <SC_MeshCount>{{ nomadNodes.length }}</SC_MeshCount>
      </SC_MeshCardTitle>
    </SC_MeshCardHead>
    <SC_MeshNote>{{ t('mesh.rns.nomad.lead') }}</SC_MeshNote>
    <SC_MeshNote v-if="downloading">
      {{ t('mesh.rns.nomad.downloading', { name: downloading }) }}{{ percentText }}
    </SC_MeshNote>

    <template v-if="current">
      <SC_MeshRow>
        <Button variant="soft" :disabled="history.length === 0" @click="back">
          {{ t('mesh.rns.nomad.back') }}
        </Button>
        <Button variant="soft" :disabled="loading" @click="reload">
          {{ t('mesh.rns.nomad.reload') }}
        </Button>
        <Button variant="soft" @click="close">{{ t('mesh.rns.nomad.close') }}</Button>
        <SC_MeshItemMeta>{{ where }}</SC_MeshItemMeta>
      </SC_MeshRow>
      <SC_MeshNote v-if="loading">{{ t('mesh.rns.nomad.loading') }}{{ percentText }}</SC_MeshNote>
      <SC_MeshError v-else-if="error">{{ errorText(error) }}</SC_MeshError>
      <SC_MeshRow v-else-if="binary">
        <SC_MeshNote>{{ t('mesh.rns.nomad.binary') }}</SC_MeshNote>
        <Button
          variant="soft"
          :disabled="!!downloading"
          @click="current && download(current.node, current.path)"
        >
          {{ t('mesh.rns.nomad.download') }}
        </Button>
      </SC_MeshRow>
      <SC_MeshNote v-else-if="lines.length === 0">{{ t('mesh.rns.nomad.pageEmpty') }}</SC_MeshNote>
      <MicronPage
        v-else
        :lines="lines"
        :form="form"
        @open="follow"
        @field="(name, value) => (form[name] = value)"
        @check="(part, on) => setMicronChecked(form, part, on)"
      />
    </template>

    <template v-else>
      <SC_MeshNote v-if="nomadNodes.length === 0">{{ t('mesh.rns.nomad.empty') }}</SC_MeshNote>
      <SC_MeshList v-else>
        <SC_MeshItem v-for="n in shown" :key="n.dest">
          <SC_MeshItemMain>
            <SC_MeshItemName>{{ n.name || n.dest.slice(0, 12) }}</SC_MeshItemName>
            <SC_MeshItemMeta>{{ describe(n) }}</SC_MeshItemMeta>
          </SC_MeshItemMain>
          <Button variant="primary" @click="open({ node: n.dest, path: DEFAULT_PAGE })">
            {{ t('mesh.rns.nomad.open') }}
          </Button>
        </SC_MeshItem>
      </SC_MeshList>

      <SC_MeshSubtitle>{{ t('mesh.rns.nomad.byAddress') }}</SC_MeshSubtitle>
      <SC_MeshForm @submit.prevent="openByAddress">
        <SC_MeshField>
          <SC_MeshInput
            v-model="addressInput"
            :placeholder="t('mesh.rns.nomad.addressPlaceholder')"
            autocomplete="off"
            spellcheck="false"
          />
        </SC_MeshField>
        <Button variant="soft" type="submit" :disabled="!typed">{{
          t('mesh.rns.nomad.open')
        }}</Button>
      </SC_MeshForm>
    </template>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import Button from '../controls/orbit-button.vue'
import MicronPage from './micron-page.vue'
import {
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshCount,
  SC_MeshError,
  SC_MeshField,
  SC_MeshForm,
  SC_MeshInput,
  SC_MeshItem,
  SC_MeshItemMain,
  SC_MeshItemMeta,
  SC_MeshItemName,
  SC_MeshList,
  SC_MeshNote,
  SC_MeshRow,
  SC_MeshSubtitle,
} from './mesh-page.styled'
import { useRnsNomad } from '@/features/mesh/use-rns-nomad'
const {
  DEFAULT_PAGE,
  setMicronChecked,
  t,
  nomadNodes,
  shown,
  describe,
  errorText,
  current,
  history,
  lines,
  form,
  loading,
  error,
  binary,
  downloading,
  percentText,
  where,
  open,
  back,
  reload,
  close,
  download,
  follow,
  addressInput,
  typed,
  openByAddress,
} = useRnsNomad()
</script>
