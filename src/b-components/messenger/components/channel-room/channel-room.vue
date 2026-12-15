<template>
  <SC_ChannelRoom>
    <SC_ChannelFeed ref="feedRef" data-testid="channel-feed" @scroll="onScroll">
      <SC_FeedStatus v-if="isLoadingOlder">
        <SC_Spinner />
      </SC_FeedStatus>
      <SC_FeedStatus v-else-if="!hasOlder && posts.length > 0">
        {{ t('messenger.channel.start') }}
      </SC_FeedStatus>

      <template v-for="item in items" :key="item.key">
        <SC_DayDivider v-if="item.day">
          <span>{{ item.day }}</span>
        </SC_DayDivider>
        <SC_NewDivider v-else-if="item.isNew" class="new-divider" data-testid="channel-new-divider">
          <span>{{ t('messenger.channel.newDivider') }}</span>
        </SC_NewDivider>
        <ChannelPost v-else-if="item.post" :post="item.post" />
      </template>

      <SC_FeedStatus v-if="isLoading">
        <SC_Spinner />
        {{ t('messenger.channel.loading') }}
      </SC_FeedStatus>
      <SC_FeedStatus v-else-if="failed">
        {{ t('messenger.channel.loadFailed') }}
        <SC_RetryButton type="button" @click="retry">{{
          t('messenger.channel.retry')
        }}</SC_RetryButton>
      </SC_FeedStatus>
      <SC_FeedStatus v-else-if="posts.length === 0">
        {{ t('messenger.channel.noPosts') }}
      </SC_FeedStatus>
    </SC_ChannelFeed>
    <!-- Поля ввода нет: канал читают. Написать автору — значок в шапке
         (ChatPartnerTitle), подписка — в профиле автора. -->
  </SC_ChannelRoom>
</template>

<script setup lang="ts">
import ChannelPost from './channel-post.vue'
import {
  SC_ChannelFeed,
  SC_ChannelRoom,
  SC_DayDivider,
  SC_FeedStatus,
  SC_NewDivider,
  SC_RetryButton,
  SC_Spinner,
} from './styled'

import { useChannelRoom } from '@/features/messenger/room/use-channel-room'
const props = defineProps<{ address: string }>()
const {
  t,
  posts,
  items,
  isLoading,
  isLoadingOlder,
  hasOlder,
  failed,
  retry,

  onScroll,
} = useChannelRoom(props)
</script>
