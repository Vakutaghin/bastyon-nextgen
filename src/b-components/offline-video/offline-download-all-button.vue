<template>
  <Button
    v-if="store.available && media.length"
    :loading="!!batchProgress"
    :disabled="allMine"
    data-testid="offline-download-all"
    @click="onClick"
  >
    <template v-if="!batchProgress" #icon>
      <CheckCircleFilled v-if="allMine" />
      <DownloadOutlined v-else />
    </template>
    {{ label }}
  </Button>
</template>

<script setup lang="ts">
// «Скачать всё» у коллекции, плейлиста и личного списка: все ролики и треки в
// «Скачанное» с одним качеством на всех. Всё уже скачано или качается —
// кнопка говорит об этом и не нажимается.

import Button from '@/components/button'
import { CheckCircleFilled, DownloadOutlined } from '@/components/icons'
import { useBatchDownload, type BatchDownloadProps } from '@/features/media/use-batch-download'
const props = withDefaults(defineProps<BatchDownloadProps>(), { complete: true })
const { store, media, allMine, batchProgress, label, onClick } = useBatchDownload(props)
</script>
