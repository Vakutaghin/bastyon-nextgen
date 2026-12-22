<script setup lang="ts">
import { useMessengerStore } from '@/features/messenger/store'
import { computed, defineAsyncComponent, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { Ellipsis } from '@lucide/vue'
import { usePostActions } from '@/features/posts/card/use-post-actions'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { useRelationActions } from '@/composables/use-relation-actions'
import { useDonateStore } from '@/stores/donate-store'
import { postBodyText } from '@/helpers/content/post-body-text'
import type { AdaptedPost } from '@/types/adapted-post'
import type { DialogOptions } from '@/services/dialog-types'
import OrbitMenu from '../overlays/orbit-menu.vue'
import Confirmation from './confirmation.vue'
const RepostDialog = defineAsyncComponent(() => import('./repost-dialog.vue'))
const props = defineProps<{ post: AdaptedPost }>()
const { t } = useI18n()
const question = shallowRef<DialogOptions>()
const repost = ref(false)
const relations = useUserRelationsStore()
const { toggleFollow } = useRelationActions((options) => {
  question.value = options
})
const {
  canBoost,
  openBoost,
  canRepost,
  canEdit,
  openEdit,
  openRepostWithText,
  canAddToList,
  addToListLabel,
  openAddToList,
  canPin,
  isPinned,
  pinning,
  togglePin,
  canReport,
  onReportPost,
  canBlockAuthor,
  isAuthorBlocked,
  onBlockAuthor,
  isOwnPost,
  canDelete,
  deleting,
  confirmDelete,
  postId,
  shareMenuOpen,
} = usePostActions(
  props,
  () => {},
  (options) => {
    question.value = options
  }
)
const items = computed(() => {
  const menu = []
  if (canEdit.value) menu.push({ id: 'edit', label: t('postCard.editAction') })
  if (canRepost.value) menu.push({ id: 'repost', label: t('postCard.repostAction') })
  if (canAddToList.value) menu.push({ id: 'list', label: addToListLabel.value })
  if (canPin.value)
    menu.push({
      id: 'pin',
      label: t(isPinned.value ? 'postCard.unpinAction' : 'postCard.pinAction'),
      disabled: pinning.value,
    })
  if (canBoost.value) menu.push({ id: 'boost', label: t('postCard.boostAction') })
  if (canBlockAuthor.value) {
    const address = props.post.author.address
    if (!isAuthorBlocked.value) {
      if (relations.isSubscriptionKnown(address))
        menu.push({
          id: 'follow',
          label: t(
            relations.isSubscribed(address)
              ? 'subscriptions.unsubscribeConfirmOk'
              : 'subscriptions.subscribe'
          ),
          disabled: relations.isSubscribePending(address),
        })
      menu.push({ id: 'chat', label: t('postCard.startChat') })
    }
    menu.push({ id: 'tip', label: t('donate.tip') })
    menu.push({
      id: 'block',
      label: t(isAuthorBlocked.value ? 'postCard.unblockAuthor' : 'postCard.blockAuthor'),
      disabled: relations.isPending(props.post.author.address),
    })
  }
  if (canReport.value) menu.push({ id: 'report', label: t('report.action') })
  if (isOwnPost.value && canDelete.value)
    menu.push({ id: 'delete', label: t('postCard.deleteAction'), disabled: deleting.value })
  return menu
})
function select(id: string) {
  if (!items.value.some((item) => item.id === id && !item.disabled)) return
  if (id === 'edit') openEdit()
  if (id === 'repost') repost.value = true
  if (id === 'boost') openBoost()
  if (id === 'follow') void toggleFollow(props.post.author.address)
  if (id === 'chat') void useMessengerStore().openInviteWithAddress(props.post.author.address)
  if (id === 'list') openAddToList()
  if (id === 'report') onReportPost()
  if (id === 'tip')
    useDonateStore().open({ address: props.post.author.address, name: props.post.author.name })
  if (id === 'pin') void togglePin()
  if (id === 'block') onBlockAuthor()
  if (id === 'delete') confirmDelete()
}
</script>
<template>
  <OrbitMenu
    :label="t('comments.actions')"
    compact
    :items="items"
    @select="select"
    @visibility="shareMenuOpen = $event"
    ><Ellipsis :size="20"
  /></OrbitMenu>
  <Confirmation v-if="question" :question="question" @close="question = undefined" />
  <RepostDialog
    v-if="repost"
    :id="postId"
    :author="post.author.name"
    :preview="post.title || postBodyText(post).slice(0, 160)"
    @expand="
      (text) => {
        repost = false
        openRepostWithText(text)
      }
    "
    @close="repost = false"
  />
</template>
