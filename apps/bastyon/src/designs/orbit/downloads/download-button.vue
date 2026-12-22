<script setup lang="ts">
import { computed, ref } from 'vue'
import { CircleCheck, CirclePause, Download, RotateCw, ArrowDownToLine } from '@lucide/vue'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useDownloadButton } from '@/features/media/offline/use-download-button'
import type { OfflinePostLike } from '@/features/media/use-offline-download'
import OrbitMenu from '../overlays/orbit-menu.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_ProgressIcon } from './styled'
const props = defineProps<{ post: OfflinePostLike }>()
const { t, item, preparing, start, statusText, label, actions, onMenu, fraction } =
  useDownloadButton(props)
const auth = useAuthStore()
const login = ref(false)
const items = computed(() => actions.value.map(({ key, label }) => ({ id: key, label })))
const icons = {
  done: CircleCheck,
  paused: CirclePause,
  failed: RotateCw,
  queued: ArrowDownToLine,
  downloading: ArrowDownToLine,
}
</script>
<template>
  <OrbitButton
    v-if="!item"
    variant="ghost"
    :busy="preparing"
    :title="label"
    :icon-label="label"
    data-testid="offline-download"
    @click="auth.isUserAuthenticated ? start() : (login = true)"
    ><Download v-if="!preparing" :size="19"
  /></OrbitButton>
  <OrbitMenu v-else compact :items="items" :label="label" @select="onMenu({ key: $event })">
    <SC_ProgressIcon
      data-testid="offline-download"
      :data-status="item.state.status"
      :title="statusText"
    >
      <component :is="icons[item.state.status]" :size="19" />
      <progress
        v-if="item.state.status === 'downloading'"
        :aria-label="label"
        :value="fraction ?? undefined"
        max="1"
      />
    </SC_ProgressIcon>
  </OrbitMenu>
  <OrbitDialog v-if="login" v-model:open="login" :title="t('header.signIn')"
    ><a href="/">{{ t('header.signIn') }}</a></OrbitDialog
  >
</template>
