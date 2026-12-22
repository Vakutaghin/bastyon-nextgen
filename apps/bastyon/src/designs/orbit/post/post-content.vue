<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { usePostRoute, type PostDestination } from '@/features/posts/use-post-route'
import { useQueuedPost } from '@/features/media/use-queued-post'
import UpNext from '../catalog/up-next.vue'
import FeedCard from '../feed/feed-card.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Notice } from '../feed/styled'
import RelatedMedia from '../catalog/related-media.vue'
import PostDiscussion from './post-discussion.vue'
const props = defineProps<{ embed?: boolean; destination?: PostDestination }>()
defineEmits<{ filter: [] }>()
const { t } = useI18n()
const route = useRoute()
const {
  txid,
  post,
  isMissing,
  isDeleted,
  isError,
  isLoading,
  retry,
  targetCommentId,
  targetParentId,
  targetReply,
} = usePostRoute(props.destination)
const { inQueue, autoplayFromQueue, upNext } = useQueuedPost(() =>
  props.embed || props.destination ? undefined : txid.value
)
</script>
<template>
  <FeedCard
    v-if="post"
    :key="txid"
    ref="queuedCard"
    :autoplay-video="autoplayFromQueue"
    @media-ended="upNext?.onEnded()"
    @media-play="upNext?.cancel()"
    :post="post"
    full
    :page="!destination"
    :embed="embed"
    @filter="$emit('filter')"
  >
    <UpNext v-if="inQueue" ref="upNext" />
    <RelatedMedia
      v-if="!embed && !destination && (post.type === 'video' || post.type === 'audio')"
      :post="post"
    />
    <PostDiscussion
      v-if="!embed"
      :post="post"
      :target-comment-id="targetCommentId"
      :target-parent-id="targetParentId"
      :target-reply="targetReply"
      :focus="!destination && route.query.discussion === '1'"
    />
  </FeedCard>
  <SC_Notice v-else-if="isDeleted || isMissing" role="status">{{
    t(isDeleted ? 'postCard.repostDeleted' : 'postPage.notFound')
  }}</SC_Notice>
  <SC_Notice v-else-if="isLoading" role="status"
    >{{ t('postPage.loading') }}<OrbitSkeleton
  /></SC_Notice>
  <SC_Notice v-else role="alert"
    >{{ t(isError ? 'postPage.error' : 'postCard.serverUnavailable')
    }}<OrbitButton @click="retry">{{ t('postCard.retry') }}</OrbitButton></SC_Notice
  >
</template>
