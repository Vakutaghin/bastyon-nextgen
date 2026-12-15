<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useVideoUploadsStore } from '@/stores/video-uploads-store'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { Capacitor } from '@capacitor/core'
import IpfsInstallModal from '@/components/ipfs/ipfs-install-modal.vue'
import AndroidLinkMenu from '@/components/android-link-menu/android-link-menu.vue'
import MiniAppPaymentModal from '@/mini-apps/ui/mini-app-payment-modal.vue'
import { isVideoDialogOpen } from '@/mini-apps/dialogs/video-dialog-controller'
import { isComplainDialogOpen } from '@/mini-apps/dialogs/complain-dialog-controller'
import DonateModal from '@/b-components/donate/donate-modal.vue'
import PaidSubscriptionModal from '@/b-components/paid-subscription/paid-subscription-modal.vue'
import BoostModal from '@/b-components/boost/boost-modal.vue'
import ShareToChatModal from '@/b-components/messenger/components/share-to-chat/share-to-chat-modal.vue'
import AddToListModal from '@/b-components/media/add-to-list-modal/add-to-list-modal.vue'
import CollectionEditorModal from '@/b-components/media/collection-editor/collection-editor-modal.vue'
import ReportModal from '@/b-components/report/report-modal.vue'
import ChainInfoModal from '@/b-components/chain-info/chain-info-modal.vue'
import HelpPanel from '@/b-components/help/help-panel.vue'
import { ImageGalleryHost } from '@/components/image-gallery'
import { useIpfsNodeViewerStore } from '@/stores/ipfs-node-viewer-store'

const isAndroid = Capacitor.getPlatform() === 'android'
const AudioCallPanel = defineAsyncComponent(
  () => import('@/b-components/messenger/components/audio-call/audio-call-panel.vue')
)
// Очередь готова до параллельной загрузки страницы и окон в WebKit.
const uploads = useVideoUploadsStore()
const VideoUploadDialog = defineAsyncComponent(
  () => import('@/b-components/video-studio/upload-dialog.vue')
)
const VideoUploadsPanel = defineAsyncComponent(
  () => import('@/b-components/video-studio/uploads-panel.vue')
)
// Скачанные ролики: лист выбора качества и окно просмотра без сети.
const OfflineQualitySheet = defineAsyncComponent(
  () => import('@/b-components/offline-video/offline-quality-sheet.vue')
)
// Окна по просьбе мини-приложений: грузятся, только когда их открыли.
const MiniAppVideoDialog = defineAsyncComponent(
  () => import('@/mini-apps/ui/mini-app-video-dialog.vue')
)
const MiniAppComplainDialog = defineAsyncComponent(
  () => import('@/mini-apps/ui/mini-app-complain-dialog.vue')
)
const OfflineVideoModal = defineAsyncComponent(
  () => import('@/b-components/offline-video/offline-video-modal.vue')
)
const offlineVideos = useOfflineVideosStore()
// Окно просмотра IPFS без своей ноды — грузится с первой ссылкой.
const IpfsNodeViewer = defineAsyncComponent(() => import('@/components/ipfs/ipfs-node-viewer.vue'))
const ipfsNodeViewer = useIpfsNodeViewerStore()
</script>

<template>
  <AudioCallPanel />
  <AndroidLinkMenu v-if="isAndroid" />
  <!-- Загрузка видео: окно из «Моих видео» и плашка с идущими загрузками. -->
  <VideoUploadDialog v-if="uploads.dialogOpen" />
  <VideoUploadsPanel />
  <!-- Скачанное: лист качества и окно ролика без сети — singleton, useOfflineVideosStore -->
  <OfflineQualitySheet v-if="offlineVideos.sheet || offlineVideos.batchSheet" />
  <OfflineVideoModal v-if="offlineVideos.opened" />
  <!-- Mini-apps payment modal — singleton, управляется через payment-modal-controller -->
  <MiniAppPaymentModal />
  <!-- Ролик и жалоба по просьбе мини-приложения — video/complain-dialog-controller -->
  <MiniAppVideoDialog v-if="isVideoDialogOpen" />
  <MiniAppComplainDialog v-if="isComplainDialogOpen" />
  <!-- Донат автору — singleton, открывается через useDonateStore -->
  <DonateModal />
  <!-- Платная подписка на автора — singleton, открывается через usePaidSubscriptionsStore -->
  <PaidSubscriptionModal />
  <!-- Продвижение поста за PKOIN — singleton, открывается через useBoostStore -->
  <BoostModal />
  <!-- «Поделиться → Отправить в чат» — singleton, открывается через useShareToChatStore -->
  <ShareToChatModal />
  <!-- «Добавить в…» и редактор коллекции — singleton, открываются useAddToListStore и useCollectionEditorStore -->
  <AddToListModal />
  <CollectionEditorModal />
  <!-- Жалоба на контент — singleton, открывается через useReportStore -->
  <ReportModal />
  <!-- «В блокчейне»: пост, комментарий, аккаунт, транзакция — singleton, открывается useChainInfoStore -->
  <ChainInfoModal />
  <!-- IPFS-модуль: consent/прогресс/desktop-only — singleton, открывается ipfs-store -->
  <IpfsInstallModal />
  <!-- IPFS без своей ноды: просмотр и скачивание узлом в приложении — singleton, открывается useIpfsNodeViewerStore -->
  <IpfsNodeViewer v-if="ipfsNodeViewer.seq > 0" />
  <!-- Контекстная справка (кнопки «?» и F1) — singleton, открывается useHelpStore().openTopic -->
  <HelpPanel />
  <!-- Просмотр картинок постов и комментариев — singleton, открывается modalStore.openImageGallery -->
  <ImageGalleryHost />
</template>
