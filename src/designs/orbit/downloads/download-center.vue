<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { Download, CircleHelp } from '@lucide/vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Badge } from '../layout/navigation.styled'
import { SC_Stream } from '../feed/styled'
import DownloadCard from './download-card.vue'
import { useDownloads } from './use-downloads'
import { SC_ProgressIcon, SC_Info } from './styled'
const center = useDownloads()
</script>
<template>
  <template v-if="center?.visible.value">
    <OrbitButton
      variant="ghost"
      aria-haspopup="dialog"
      :icon-label="center.label.value"
      :title="center.label.value"
      :aria-expanded="center.open.value"
      data-testid="header-downloads"
      @click="center.open.value = true"
    >
      <SC_ProgressIcon
        ><Download :size="21" /><progress
          v-if="center.activeCount.value"
          :aria-label="center.label.value"
          :value="center.overall.value ?? undefined"
          max="1"
      /></SC_ProgressIcon>
      <SC_Badge v-if="center.activeCount.value" aria-hidden="true">{{
        center.activeCount.value
      }}</SC_Badge>
    </OrbitButton>
    <OrbitDialog
      v-if="center.open.value"
      v-model:open="center.open.value"
      :title="center.t('offlineVideo.downloadsTitle')"
      placement="right"
    >
      <SC_Stream data-testid="header-downloads-menu">
        <DownloadCard
          v-for="item in center.shown.value"
          :key="item.id"
          :item="item"
          compact
          @play="center.play(item)"
        />
        <SC_Info
          ><TopicLink topic="offline-video#where" :aria-label="center.t('help.contextLink')"
            ><CircleHelp :size="18"
          /></TopicLink>
          {{ center.t('offlineVideo.downloadsWhere') }}</SC_Info
        >
      </SC_Stream>
      <template #actions>
        <OrbitButton data-testid="header-downloads-all" @click="center.openAll">{{
          center.t(
            'offlineVideo.downloadsAll',
            { n: center.store.mine.length },
            center.store.mine.length
          )
        }}</OrbitButton>
      </template>
    </OrbitDialog>
  </template>
</template>
