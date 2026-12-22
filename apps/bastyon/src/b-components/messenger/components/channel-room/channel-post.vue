<template>
  <!-- Пост — пузырём, как сообщение; по нажатию открывается целиком: оценки, комментарии, «Поделиться». -->
  <SC_Post
    role="button"
    tabindex="0"
    data-testid="channel-post"
    :data-txid="post.txid"
    :aria-label="t('messenger.channel.openPost')"
    @click="open(false)"
    @keydown.enter.prevent="open(false)"
    @keydown.space.prevent="open(false)"
  >
    <SC_PostRepost v-if="post.repost">
      <RetweetOutlined />
      {{ repostLabel }}
    </SC_PostRepost>

    <SC_PostLocked v-if="restriction">
      <LockOutlined />
      {{ t(`postCard.visibility.${restriction}`) }}
    </SC_PostLocked>

    <template v-else>
      <!-- Картинки — сеткой, как в ленте; нажатие открывает их в просмотрщике. -->
      <SC_PostMedia v-if="post.images.length > 0">
        <PostCardImages :images="post.images" />
      </SC_PostMedia>
      <!-- Ролик: обложка, по нажатию — окно поста, и видео сразу играет. -->
      <SC_PostVideo
        v-else-if="isVideo"
        role="button"
        tabindex="0"
        data-testid="channel-video"
        :class="{ 'has-aspect': !!coverAspect }"
        :style="coverStyle"
        :aria-label="t('messenger.channel.watchVideo')"
        @click.stop="open(true)"
        @keydown.enter.stop.prevent="open(true)"
        @keydown.space.stop.prevent="open(true)"
      >
        <img
          v-if="videoCover"
          :src="videoCover"
          alt=""
          loading="lazy"
          @error="coverFailed = true"
        />
        <SC_PlayBadge aria-hidden="true"><PlayIcon /></SC_PlayBadge>
        <SC_VideoSource v-if="embed">{{
          embed.kind === 'vimeo' ? 'Vimeo' : 'YouTube'
        }}</SC_VideoSource>
      </SC_PostVideo>
      <SC_PostKind v-if="kind === 'article'">{{
        t('messenger.channel.kinds.article')
      }}</SC_PostKind>

      <SC_PostTitle v-if="post.title">{{ post.title }}</SC_PostTitle>
      <SC_PostText v-if="text">{{ text }}</SC_PostText>
      <SC_ReadMore v-if="truncated">{{ t('messenger.channel.readMore') }}</SC_ReadMore>
    </template>

    <SC_PostFooter>
      <SC_PostStat
        v-if="post.scoreCnt > 0"
        :title="t('messenger.channel.rating', { n: post.scoreCnt }, post.scoreCnt)"
      >
        <StarFilled />
        {{ post.ratingStars.toFixed(1) }}
      </SC_PostStat>
      <SC_PostStat
        v-if="post.comments > 0"
        :title="t('messenger.channel.comments', { n: post.comments }, post.comments)"
      >
        <MessageOutlined />
        {{ post.comments }}
      </SC_PostStat>
      <SC_PostTime :title="fullDate">{{ clock }}</SC_PostTime>
    </SC_PostFooter>
  </SC_Post>
</template>

<script setup lang="ts">
import {
  LockOutlined,
  MessageOutlined,
  PlayIcon,
  RetweetOutlined,
  StarFilled,
} from '@/components/icons'
import { useModalStore } from '@/stores/modal-store'
import PostCardImages from '@/b-components/content/post-card/components/post-card-images/post-card-images.vue'
import type { AdaptedPost } from '@/types/adapted-post'
import {
  SC_PlayBadge,
  SC_Post,
  SC_PostFooter,
  SC_PostKind,
  SC_PostLocked,
  SC_PostMedia,
  SC_PostRepost,
  SC_PostStat,
  SC_PostText,
  SC_PostTime,
  SC_PostTitle,
  SC_PostVideo,
  SC_ReadMore,
  SC_VideoSource,
} from './styled'

import { useChannelPost } from '@/features/messenger/room/use-channel-post'
const props = defineProps<{ post: AdaptedPost }>()
const modalStore = useModalStore()
const {
  t,
  kind,
  restriction,
  repostLabel,
  truncated,
  text,
  embed,
  isVideo,
  coverAspect,
  coverStyle,
  coverFailed,
  videoCover,
  clock,
  fullDate,
} = useChannelPost(props)
function open(autoplay: boolean): void {
  // Окно поста принимает и адаптированный пост ленты (как post-embed), тип у него сырой.
  modalStore.openPostModal(
    props.post as unknown as Parameters<typeof modalStore.openPostModal>[0],
    { autoplay }
  )
}
</script>
