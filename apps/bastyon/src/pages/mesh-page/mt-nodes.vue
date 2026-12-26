<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>
        {{ t('mesh.mt.nodes.title') }}
        <SC_MeshCount>{{ nodes.length }}</SC_MeshCount>
      </SC_MeshCardTitle>
    </SC_MeshCardHead>

    <MtDiagnostics />
    <SC_MeshNote v-if="nodes.length === 0">{{ t('mesh.mt.nodes.empty') }}</SC_MeshNote>

    <template v-else>
      <SC_MeshInput
        v-if="nodes.length > 8"
        v-model="query"
        type="search"
        :placeholder="t('mesh.mt.nodes.search')"
        autocomplete="off"
      />
      <SC_MeshList>
        <SC_MeshItem v-for="n in shown" :key="n.num">
          <SC_MeshItemMain>
            <SC_MeshItemName>
              {{ nameOf(n) }}
              <SC_MeshBadge v-if="n.isFavorite">{{ t('mesh.mt.nodes.favorite') }}</SC_MeshBadge>
              <SC_MeshBadge
                v-if="n.user && !n.user.publicKey"
                :title="t('mesh.mt.nodes.noKeyHint')"
              >
                {{ t('mesh.mt.nodes.noKey') }}
              </SC_MeshBadge>
            </SC_MeshItemName>
            <SC_MeshItemMeta>{{ describe(n) }}</SC_MeshItemMeta>
          </SC_MeshItemMain>
          <SC_MeshItemActions>
            <Button v-if="canWrite(n)" size="small" type="primary" @click="write(n)">
              {{ t('mesh.contacts.write') }}
            </Button>
            <Button v-if="!n.user?.publicKey" size="small" @click="requestKey(n)">
              {{ t('mesh.mt.nodes.requestKey') }}
            </Button>
            <Button size="small" danger @click="confirmRemove(n)">
              {{ t('mesh.mt.nodes.remove') }}
            </Button>
          </SC_MeshItemActions>
        </SC_MeshItem>
      </SC_MeshList>
      <SC_MeshLinkButton v-if="hiddenCount > 0" type="button" @click="showAll = true">
        {{ t('mesh.mt.nodes.more', { n: filtered.length }) }}
      </SC_MeshLinkButton>
    </template>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import MtDiagnostics from '@/ui/meshtastic/diagnostics.vue'
import Button from '@/components/button'
import {
  SC_MeshBadge,
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshCount,
  SC_MeshInput,
  SC_MeshItem,
  SC_MeshItemActions,
  SC_MeshItemMain,
  SC_MeshItemMeta,
  SC_MeshItemName,
  SC_MeshLinkButton,
  SC_MeshList,
  SC_MeshNote,
} from './mesh-page.styled'
import { useMtNodes } from '@/features/mesh/use-mt-nodes'
const {
  t,
  nodes,
  query,
  showAll,
  nameOf,
  filtered,
  shown,
  hiddenCount,
  canWrite,
  describe,
  write,
  requestKey,
  confirmRemove,
} = useMtNodes()
</script>
