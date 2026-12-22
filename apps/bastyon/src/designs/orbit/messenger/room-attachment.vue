<script setup lang="ts">
import { usePreviewLink } from '../explorer/use-tx-preview'
import { ref, computed, watch, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download, Play, RotateCw, Coins } from '@lucide/vue'
import { useMessengerStore } from '@/features/messenger/store'
import type { Message } from '@/features/messenger/types'
import { formatPkoinAmount, type PkoinTransferInfo } from '@/features/messenger/lib/pkoin-transfer'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { downloadMedia } from '@/helpers/common/download-media'
import Gallery from '../media/gallery.vue'
import OrbitButton from '../controls/orbit-button.vue'
import RoomAudio from './room-audio.vue'
const { open: openChain, explorerRouteFor } = usePreviewLink()
const props = defineProps<{ message: Message; mine: boolean }>()
const { t } = useI18n()
const store = useMessengerStore()
const tx = computed(() => props.message.info?.transaction as PkoinTransferInfo | undefined)
const name = computed(() =>
  typeof props.message.info?.name === 'string'
    ? props.message.info.name
    : t('chat.' + props.message.type + 'Message')
)
const src = ref('')
const busy = ref(false)
const failed = ref(false)
const zoom = ref(false)
let version = 0
async function load(download = false) {
  if (busy.value) return
  const seq = ++version
  const m = props.message
  const fallback =
    m.type === 'image'
      ? 'image/jpeg'
      : m.type === 'video'
        ? 'video/mp4'
        : 'application/octet-stream'
  busy.value = true
  failed.value = false
  try {
    const url =
      src.value ||
      (m.url?.startsWith('blob:')
        ? m.url
        : await store.fetchAndDecryptMedia(m, m.info?.mimetype || fallback))
    if (version !== seq) return
    if (!url) {
      failed.value = true
      return
    }
    src.value = url
    if (download && (await downloadMedia(url, name.value)) === 'failed') failed.value = true
  } catch {
    if (version === seq) failed.value = true
  } finally {
    if (version === seq) busy.value = false
  }
}
watch(
  () => props.message.url,
  () => {
    version++
    busy.value = false
    failed.value = false
    src.value = ''
    zoom.value = false
    if (props.message.type === 'image') void load()
  },
  { immediate: true }
)
onScopeDispose(() => {
  version++
})
</script>
<template>
  <div v-if="message.type === 'transaction' && tx" class="transaction">
    <small><Coins :size="15" /> {{ t(mine ? 'chat.pkoinSent' : 'chat.pkoinReceived') }}</small>
    <div>{{ formatPkoinAmount(Number(tx.amount)) }} PKOIN</div>
    <span v-if="tx.message">{{ tx.message }}</span>
    <RouterLink
      v-if="tx.txid"
      custom
      v-slot="{ href }"
      :to="explorerRouteFor({ kind: 'tx', txid: tx.txid })"
    >
      <a
        :href="href"
        @click="openChain($event, { kind: 'tx', txid: tx.txid }, () => store.closeFullScreen())"
        >{{ t('chainInfo.action') }} - {{ tx.txid.slice(0, 12) }}</a
      >
    </RouterLink>
  </div>
  <RoomAudio
    v-else-if="message.type === 'audio'"
    :key="message.id + message.url"
    :message="message"
  />
  <template v-else>
    <button
      v-if="message.type === 'image' && src && !failed"
      class="photo"
      type="button"
      @click="zoom = true"
    >
      <img :src="src" :alt="name" @error="failed = true" />
    </button>
    <Gallery v-if="zoom && src" :images="[src]" :start="0" @close="zoom = false" />
    <video
      v-if="message.type === 'video' && src && !failed"
      :src="src"
      controls
      playsinline
      @error="failed = true"
    />
    <OrbitButton
      v-else-if="message.type === 'video' && !failed"
      variant="soft"
      :busy="busy"
      @click="load()"
      ><Play :size="17" />{{ t('chat.play') }}</OrbitButton
    >
    <div
      v-if="message.type === 'file' || failed || (!src && message.type === 'image')"
      class="file"
    >
      <span
        >{{ name
        }}<small v-if="message.info?.size">
          - {{ formatFileSize(Number(message.info.size)) }}</small
        ></span
      >
      <OrbitButton
        variant="soft"
        :busy="busy"
        :icon-label="t(failed ? 'chat.retry' : 'chat.download')"
        @click="load(message.type === 'file')"
      >
        <RotateCw v-if="failed" :size="17" /><Download v-else :size="17" />
      </OrbitButton>
    </div>
    <small v-if="failed" role="alert">{{ t('chat.loadFailed') }}</small>
  </template>
  <small v-if="message.status === 'sending'">{{
    t('chat.uploading', { progress: message.info?.uploadProgress ?? 0 })
  }}</small>
</template>
