<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { ListVideo } from '@lucide/vue'
import { usePlayback } from '@/composables/use-playback'
import OrbitButton from '../controls/orbit-button.vue'

const { t } = useI18n()
const route = useRoute()
const { queue, openCurrent } = usePlayback()
</script>
<template>
  <OrbitButton
    v-if="
      queue.current?.type === 'video' &&
      !(route.name === 'post' && route.params.txid === queue.current.id)
    "
    variant="soft"
    :icon-label="t('media.queue')"
    :title="queue.current.title"
    data-testid="queue-return"
    @click="openCurrent"
    ><ListVideo :size="20"
  /></OrbitButton>
</template>
