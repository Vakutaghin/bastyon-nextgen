<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle
        >NomadNet <SC_MeshCount>{{ rns.nomadNodes.length }}</SC_MeshCount></SC_MeshCardTitle
      >
    </SC_MeshCardHead>
    <NomadBrowser :key="rns.profile + '/' + rns.status" />
  </SC_MeshCard>
</template>

<script setup lang="ts">
import { SC_MeshCard, SC_MeshCardHead, SC_MeshCardTitle, SC_MeshCount } from './mesh-page.styled'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import NomadBrowser from '@/ui/nomad/nomad-browser.vue'
const rns = useReticulumStore()
</script>
