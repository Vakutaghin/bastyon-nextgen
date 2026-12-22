<script setup lang="ts">
import { defineAsyncComponent, shallowRef, watch, onScopeDispose } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/blockchain'
import { useModalStore } from '@/stores/modal-store'
import { useReportStore } from '@/stores/report-store'
import { useBoostStore } from '@/stores/boost-store'
import { useDonateStore } from '@/stores/donate-store'
import { useShareToChatStore } from '@/stores/share-to-chat-store'
import { useCollectionEditorStore } from '@/stores/collection-editor-store'
import { useAddToListStore } from '@/stores/add-to-list-store'
import type { DialogOptions } from '@/services/dialog-types'
import Confirmation from './confirmation.vue'
const Editor = defineAsyncComponent(() => import('../composer/post-editor.vue'))
const modal = useModalStore()
const ListPicker = defineAsyncComponent(() => import('./list-picker.vue'))
const ChatPicker = defineAsyncComponent(() => import('./chat-picker.vue'))
const ReportDialog = defineAsyncComponent(() => import('./report-dialog.vue'))
const BoostDialog = defineAsyncComponent(() => import('./boost-dialog.vue'))
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
const subscriptions = usePaidSubscriptionsStore()
const PurchaseDialog = defineAsyncComponent(
  () => import('../money/subscriptions/purchase-dialog.vue')
)
const boost = useBoostStore()
const DonationDialog = defineAsyncComponent(() => import('./donation-dialog.vue'))
const auth = useAuthStore()
const route = useRoute()
const collectionEditor = useCollectionEditorStore()
const CollectionEditor = defineAsyncComponent(() => import('../collections/collection-editor.vue'))
const lists = useAddToListStore()
const share = useShareToChatStore()
const report = useReportStore()
const donate = useDonateStore()
const question = shallowRef<DialogOptions>()
function close() {
  subscriptions.closeModal()
  if (modal.postComposerModal.isOpen) modal.closePostComposerModal()
  question.value = undefined
  for (const store of [collectionEditor, lists, share, report, donate, boost])
    if (store.isOpen) store.close()
}
watch([() => auth.getUserAddress, () => auth.isUserAuthenticated, () => route.fullPath], close, {
  flush: 'sync',
})
onScopeDispose(close)
</script>
<template>
  <template v-if="auth.isUserAuthenticated && auth.getUserAddress">
    <Editor
      v-if="modal.postComposerModal.isOpen && route.name !== 'compose'"
      :mode="modal.postComposerModal.mode"
      :source="modal.postComposerModal.source"
      :video="modal.postComposerModal.video"
      :share="modal.postComposerModal.share"
      :repost-text="modal.postComposerModal.repostText"
      @close="modal.closePostComposerModal()"
    />
    <CollectionEditor v-if="collectionEditor.isOpen" :key="collectionEditor.seq" />
    <ListPicker v-if="lists.isOpen" :key="lists.target?.postId" />
    <ChatPicker v-if="share.isOpen" :key="share.target?.link" />
    <ReportDialog v-if="report.isOpen" @ask="question = $event" />
    <PurchaseDialog v-if="subscriptions.modal.open" :key="subscriptions.modal.author" />
    <BoostDialog v-if="boost.isOpen" />
    <DonationDialog v-if="donate.isOpen" />
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
  </template>
</template>
