<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { ref, shallowRef } from 'vue'
import { Capacitor } from '@capacitor/core'
import { CircleHelp, Download, HardDrive, Settings2, Trash2 } from '@lucide/vue'
import type { DialogOptions } from '@/services/dialog-types'
import { useDownloadsList } from '@/features/media/offline/use-downloads-list'
import { OFFLINE_QUALITY_CHOICES } from '@/stores/offline-videos-store'
import Confirmation from '../actions/confirmation.vue'
import OrbitLoader from '../loader/orbit-loader.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSwitch from '../controls/orbit-switch.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import { SC_Line, SC_Info } from './styled'
import DownloadCard from './download-card.vue'
const props = defineProps<{ kind: 'audio' | 'video' }>()
const question = shallowRef<DialogOptions>()
const settings = ref(false)
const android = Capacitor.getPlatform() === 'android'
const { t, store, list, usedText, emptyKey, confirmRemoveAll } = useDownloadsList(
  props,
  (options) => (question.value = options)
)
</script>
<template>
  <SC_Stream data-testid="offline-downloads">
    <SC_Line v-if="store.available">
      <HardDrive :size="19" />
      <strong>{{ t('offlineVideo.used', { size: usedText }) }}</strong>
      <TopicLink topic="offline-video#where" :aria-label="t('help.contextLink')"
        ><CircleHelp :size="18"
      /></TopicLink>
      <div>
        <OrbitButton
          variant="ghost"
          :icon-label="t('offlineVideo.settingsTitle')"
          :title="t('offlineVideo.settingsTitle')"
          data-testid="offline-settings"
          @click="settings = true"
          ><Settings2 :size="19"
        /></OrbitButton>
        <OrbitButton
          v-if="list.length"
          variant="ghost"
          class="remove"
          data-testid="offline-remove-all"
          :aria-label="t('offlineVideo.removeAll')"
          :title="t('offlineVideo.removeAll')"
          @click="confirmRemoveAll"
          ><Trash2 :size="17" /> <span>{{ t('offlineVideo.removeAll') }}</span></OrbitButton
        >
      </div>
    </SC_Line>
    <OrbitLoader v-if="!store.ready" />
    <SC_Notice v-else-if="!list.length"
      ><Download :size="26" />{{
        store.available ? t(emptyKey) : t('offlineVideo.notHere')
      }}</SC_Notice
    >
    <DownloadCard
      v-for="item in list"
      :key="item.id"
      :item="item"
      @play="store.openPlayer(item.id)"
    />
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
    <OrbitDialog v-if="settings" v-model:open="settings" :title="t('offlineVideo.settingsTitle')">
      <SC_Info>
        <strong>{{ t('offlineVideo.defaultQuality') }}</strong>
        <div role="group" :aria-label="t('offlineVideo.defaultQuality')">
          <OrbitButton
            v-for="q in OFFLINE_QUALITY_CHOICES"
            :key="q"
            :variant="store.qualityPref === q ? 'primary' : 'soft'"
            :aria-pressed="store.qualityPref === q"
            @click="store.setQualityPref(q)"
            >{{ q === 'ask' ? t('offlineVideo.ask') : q + 'p' }}</OrbitButton
          >
        </div>
        <OrbitSwitch
          v-if="android"
          :label="t('offlineVideo.wifiOnly')"
          :model-value="store.wifiOnly"
          @update:model-value="store.setWifiOnly"
        />
        <OrbitSwitch
          :label="t('offlineVideo.autoSubs')"
          :description="t('offlineVideo.autoSubsHint')"
          :model-value="store.autoSubs"
          @update:model-value="store.setAutoSubs"
        />
        <RouterLink to="/settings?tab=system" @click="settings = false">{{
          t('settings.tabs.system')
        }}</RouterLink>
      </SC_Info>
    </OrbitDialog>
  </SC_Stream>
</template>
