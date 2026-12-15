<script setup lang="ts">
import { useMiniAppComplainDialog } from '@/features/mini-apps/use-mini-app-complain-dialog'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import TopicLink from '../help/topic-link.vue'
import { SC_Actions } from '../actions/styled'
const { REASONS, CSAM, t, request, selected, sending, error, send, close } =
  useMiniAppComplainDialog()
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="t('miniapps.complainTitle', { name: request?.appName ?? '' })"
    :persistent="sending"
    @update:open="close"
  >
    <SC_Actions>
      <p>{{ t('miniapps.complainIntro') }} <TopicLink topic="reports#mini-apps" /></p>
      <label v-for="id in REASONS" :key="id" :class="{ danger: id === CSAM }">
        <input type="radio" v-model="selected" :value="id" :disabled="sending" />{{
          t(`report.reason${id}`)
        }}
      </label>
      <p role="alert" v-if="error">{{ error }}</p>
    </SC_Actions>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="sending" @click="close">{{
        t('report.cancel')
      }}</OrbitButton>
      <OrbitButton variant="danger" :busy="sending" :disabled="selected === null" @click="send">{{
        t('report.submit')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
