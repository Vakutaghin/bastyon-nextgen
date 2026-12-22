<script setup lang="ts">
import { isMarketPreview } from '@/mini-apps/registry/barteron'
import { provide, computed, defineAsyncComponent, shallowRef, watch } from 'vue'
import { useAppLockStore } from '@/stores/app-lock-store'
import { useHelpHotkey } from '@/composables/use-help-hotkey'
import { useHelpStore } from '@/stores/help-store'
import ServiceDialogs from '../overlays/service-dialogs.vue'
import { isPaymentModalOpen } from '@/mini-apps/dialogs/payment-modal-controller'
import { isVideoDialogOpen } from '@/mini-apps/dialogs/video-dialog-controller'
import { isComplainDialogOpen } from '@/mini-apps/dialogs/complain-dialog-controller'
const Payment = defineAsyncComponent(() => import('../mini-apps/payment-dialog.vue'))
const AppVideo = defineAsyncComponent(() => import('../mini-apps/video-dialog.vue'))
const Complaint = defineAsyncComponent(() => import('../mini-apps/complaint-dialog.vue'))
import LockConfirm from '../settings/lock-confirm.vue'
import LockScreen from '../settings/lock-screen.vue'
import { getVaultStatus } from '@/blockchain/storage'
import { provideNetworkControls } from '../settings/use-network-controls'
import { useAuthStore } from '@/blockchain'
import { useMessengerStore } from '@/features/messenger/store'
import CallPanel from '../messenger/call-panel.vue'
import MessengerButton from '../messenger/messenger-button.vue'
import { provideTxPreview } from '../explorer/use-tx-preview'
import { useRoute } from 'vue-router'
import { useUploads } from '../studio/use-uploads'
import UploadQueue from '../studio/upload-queue.vue'
import { usePlaybackQueueStore } from '@/stores/playback-queue-store'
import { provideNotifications } from '../notifications/use-center'
import NotificationWindows from '../notifications/notification-windows.vue'
import { provideIpfs } from '../media/use-open-ipfs'
import IpfsWindows from '../media/ipfs-windows.vue'
import { fullClientKey, providePanels } from './use-shell'
import ActionDialogs from '../actions/action-dialogs.vue'
import OrbitToasts from '../overlays/orbit-toasts.vue'
import { provideDownloads } from '../downloads/use-downloads'
import { useAppShell } from '@/composables/use-app-shell'

// Сессией и маршрутизацией владеет корень приложения. При смене аккаунта
// закрываются и вложенные окна чтения, отправки и просмотра картинок.
const pageKey = useAppShell()
const auth = useAuthStore()
const messenger = useMessengerStore()
const chatOwner = computed(() => (auth.isUserAuthenticated ? auth.getUserAddress : null))
const callDock = shallowRef<HTMLElement | null>(null)
const MessengerWindow = defineAsyncComponent(() => import('../messenger/messenger-window.vue'))
watch(
  chatOwner,
  (_, previous) => {
    if (previous) messenger.closeFullScreen()
  },
  { flush: 'sync' }
)
const { store: offline, OfflinePlayer } = provideDownloads()
const QualityDialog = defineAsyncComponent(() => import('../catalog/quality-dialog.vue'))
const queue = usePlaybackQueueStore()
const OrbitMiniPlayer = defineAsyncComponent(() => import('../mini-player/orbit-mini-player.vue'))
const props = defineProps<{ standalone?: boolean }>()
const route = useRoute()
const help = useHelpStore()
const lock = useAppLockStore()
const HelpPanel = defineAsyncComponent(() => import('../help/help-panel.vue'))
// В полном клиенте F1 уже зарегистрирован в корне.
if (props.standalone) useHelpHotkey(() => !lock.locked)

const { store: uploads, owner } = useUploads(props.standalone)
const UploadDialog = defineAsyncComponent(() => import('../studio/upload-dialog.vue'))
provideNotifications()
const txPreview = provideTxPreview(chatOwner)
const TxPreview = defineAsyncComponent(() => import('../explorer/tx-preview.vue'))
provide(fullClientKey, !props.standalone)
providePanels()
provideIpfs()
const network = provideNetworkControls()
const NetworkControls = defineAsyncComponent(() => import('../settings/network-controls.vue'))
const UpdatePrompt = defineAsyncComponent(() => import('../settings/update-prompt.vue'))
// В основном клиенте замком владеет корень. Витрина не запускает восстановление сейфа.
const lockReady = props.standalone && getVaultStatus() === 'unlocked'
</script>
<template>
  <UploadQueue
    v-if="owner && route.name !== 'my-videos' && !isMarketPreview(route.params.appId)"
    floating
  />
  <UploadDialog v-if="owner && uploads.dialogOpen" :key="owner" />
  <template v-if="chatOwner">
    <CallPanel :key="'call-' + chatOwner" :dock="callDock" />
    <MessengerWindow
      @dock="callDock = $event"
      v-if="messenger.isOpen || messenger.isFullScreen"
      :key="chatOwner"
    />
    <MessengerButton v-else-if="!isMarketPreview(route.params.appId)" />
  </template>
  <LockScreen v-if="lockReady" />
  <LockConfirm v-if="lockReady" />
  <NetworkControls v-if="network" :key="network" :kind="network" @close="network = undefined" />
  <UpdatePrompt :automatic="!standalone" />
  <OrbitToasts v-if="standalone" />
  <NotificationWindows />
  <IpfsWindows />
  <ActionDialogs />
  <ServiceDialogs v-if="standalone" />
  <HelpPanel v-if="help.panelTopic && !lock.locked" />
  <Payment v-if="isPaymentModalOpen" />
  <Complaint v-if="isComplainDialogOpen" />
  <AppVideo v-if="isVideoDialogOpen" />
  <TxPreview v-if="txPreview.isOpen" />
  <router-view :key="pageKey" />
  <OfflinePlayer v-if="offline.opened" />
  <QualityDialog v-if="offline.sheet || offline.batchSheet" />
  <OrbitMiniPlayer v-if="queue.active && !isMarketPreview(route.params.appId)" />
</template>
