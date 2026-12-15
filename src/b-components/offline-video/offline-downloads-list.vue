<template>
  <SC_List data-testid="offline-downloads">
    <SC_ListHead v-if="list.length">
      <span
        >{{ t('offlineVideo.used', { size: usedText }) }} <HelpLink topic="offline-video#where"
      /></span>
      <Button size="small" danger data-testid="offline-remove-all" @click="confirmRemoveAll">
        {{ t('offlineVideo.removeAll') }}
      </Button>
    </SC_ListHead>
    <OfflineDownloadCard v-for="item in list" :key="item.id" :item="item" />
    <SC_Empty v-if="store.ready && !list.length">
      {{ store.available ? t(emptyKey) : t('offlineVideo.notHere') }}
    </SC_Empty>
  </SC_List>
</template>

<script setup lang="ts">
import OfflineDownloadCard from './offline-download-card.vue'
import Modal from '@/components/modal'
import Button from '@/components/button'
import HelpLink from '@/b-components/help/help-link.vue'
import { SC_Empty, SC_List, SC_ListHead } from './offline-video.styled'
import { useDownloadsList } from '@/features/media/offline/use-downloads-list'
const props = defineProps<{ kind: 'video' | 'audio' }>()
const { t, store, list, usedText, emptyKey, confirmRemoveAll } = useDownloadsList(
  props,
  (options) => Modal.confirm(options)
)
</script>
