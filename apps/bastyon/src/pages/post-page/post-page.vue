<template>
  <SC_PostPage class="adj">
    <!-- Заголовок страницы для диктора: заголовок поста в карточке — h3, и
         не у каждого поста он есть. -->
    <h1 class="visually-hidden">{{ t('routes.post') }}</h1>
    <SC_PostPageInner @play.capture="upNext?.cancel()">
      <SC_PostStatus v-if="isLoading">
        <Spin :tip="t('postPage.loading')">
          <template #indicator>
            <LoadingOutlined :style="ICON_PRIMARY_40" spin />
          </template>
        </Spin>
      </SC_PostStatus>

      <template v-else-if="post">
        <PostCard
          :key="txid"
          ref="queuedCard"
          :post="post"
          :show-full="true"
          :target-comment-id="targetCommentId"
          :target-parent-id="targetParentId"
          :target-reply="targetReply"
          :autoplay-video="autoplayFromQueue"
          @media-ended="upNext?.onEnded()"
        />

        <UpNext v-if="inQueue" ref="upNext" />

        <RelatedVideos
          v-if="isVideoPost && post.author?.address"
          :author-address="post.author.address"
          :exclude-txid="String(post.txid || post.hash || post.id || '')"
        />
      </template>

      <SC_PostStatus v-else-if="isDeleted">{{ t('postCard.repostDeleted') }}</SC_PostStatus>
      <SC_PostStatus v-else-if="isMissing">{{ t('postPage.notFound') }}</SC_PostStatus>
      <SC_PostStatus v-else-if="isError">{{ t('postPage.error') }}</SC_PostStatus>
    </SC_PostPageInner>
  </SC_PostPage>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { LoadingOutlined } from '@/components/icons'
import { ICON_PRIMARY_40 } from '@/styles/icon-styles'
import Spin from '@/components/spin/spin.vue'
import PostCard from '@/b-components/content/post-card/post-card.vue'
import RelatedVideos from './related-videos/related-videos.vue'
import UpNext from './up-next/up-next.vue'
import { useQueuedPost } from '@/features/media/use-queued-post'
import { usePostRoute } from '@/features/posts/use-post-route'
import { SC_PostPage, SC_PostPageInner, SC_PostStatus } from './post-page.styled'

const { t } = useI18n()

const {
  txid,
  targetCommentId,
  targetParentId,
  targetReply,
  post,
  isLoading,
  isDeleted,
  isMissing,
  isError,
} = usePostRoute()

// Ролик из очереди проигрывания (плейлист, «Сохранённые»): «Далее» и автопереход.
const { inQueue, autoplayFromQueue, upNext } = useQueuedPost(() => txid.value)

const isVideoPost = computed<boolean>(
  () => post.value?.type === 'video' || post.value?.type === 'audio'
)
</script>
