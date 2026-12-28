<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { pendingPostToAdapted } from '@/composables/pending-post-adapter'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import PostContent from '../post/post-content.vue'
import FeedCard from '../feed/feed-card.vue'
import NotificationList from './notification-list.vue'
import PendingEvents from './pending-events.vue'
import { useCenter } from './use-center'

const { t } = useI18n()
const router = useRouter()
const { post, visible, pending, close } = useCenter()
const { panel, previewScheduled, previewOpen, previewConfirmed, previewPost, myAuthor } = pending
const preview = computed(() => {
  if (!previewPost.value || !myAuthor.value) return
  const adapted = pendingPostToAdapted(previewPost.value, myAuthor.value)
  return previewConfirmed.value ? { ...adapted, pending: false } : adapted
})
function feed() {
  close()
  void router.push('/')
}
</script>
<template>
  <NotificationList v-if="visible" />
  <PendingEvents v-if="panel" />
  <OrbitDialog
    v-if="post"
    :open="true"
    :title="t('routes.post')"
    placement="reader"
    @update:open="close"
  >
    <PostContent
      :key="[post.postId, post.commentId, post.reply].join(':')"
      :destination="post"
      @filter="feed"
    />
  </OrbitDialog>
  <OrbitDialog
    v-model:open="previewOpen"
    :title="t('header.pendingPostPreviewTitle')"
    placement="reader"
  >
    <p v-if="!previewScheduled" role="status">
      {{
        t(previewConfirmed ? 'header.pendingPostConfirmedNote' : 'header.pendingPostPreviewNote')
      }}
    </p>
    <FeedCard v-if="preview" :post="preview" full @filter="feed" />
  </OrbitDialog>
</template>
