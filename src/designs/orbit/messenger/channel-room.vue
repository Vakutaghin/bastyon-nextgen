<script setup lang="ts">
import { shallowRef, defineAsyncComponent, ref } from 'vue'
import { MessageCircle } from '@lucide/vue'
import type { AdaptedPost } from '@/types/adapted-post'
import { useMessengerStore } from '@/features/messenger/store'
import { useChannelRoom } from '@/features/messenger/room/use-channel-room'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import ChannelRow from './channel-row.vue'
import ChannelPost from './channel-post.vue'
import { SC_Room } from './room.styled'
const FeedCard = defineAsyncComponent(() => import('../feed/feed-card.vue'))
const PostDiscussion = defineAsyncComponent(() => import('../post/post-discussion.vue'))
const props = defineProps<{ address: string }>()
defineEmits<{ profile: [address: string] }>()
const store = useMessengerStore()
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
  loadOlderKeepingPlace,
} = useChannelRoom(props)
const reading = shallowRef<AdaptedPost>()
const autoplay = ref(false)
function read(post: AdaptedPost, play: boolean) {
  autoplay.value = play
  reading.value = post
}
</script>
<template>
  <SC_Room>
    <div class="heading">
      <ChannelRow :address="address" preview @profile="$emit('profile', address)" />
      <OrbitButton
        variant="ghost"
        data-testid="channel-write"
        :icon-label="t('messenger.channel.writeToAuthor')"
        @click="store.openInviteWithAddress(address)"
        ><MessageCircle :size="19"
      /></OrbitButton>
    </div>
    <div class="history">
      <div ref="feedRef" class="viewport" data-testid="channel-feed" @scroll="onScroll">
        <div class="content">
          <div class="note" v-if="isLoading" role="status">
            {{ t('messenger.channel.loading') }}
          </div>
          <div class="note" v-else-if="failed" role="alert">
            {{ t('messenger.channel.loadFailed')
            }}<OrbitButton variant="soft" @click="retry">{{
              t('messenger.channel.retry')
            }}</OrbitButton>
          </div>
          <div class="note" v-else-if="!posts.length">{{ t('messenger.channel.noPosts') }}</div>
          <div class="note" v-else-if="hasOlder">
            <OrbitButton variant="ghost" :busy="isLoadingOlder" @click="loadOlderKeepingPlace">{{
              t('search.loadMore')
            }}</OrbitButton>
          </div>
          <div class="note" v-else>{{ t('messenger.channel.start') }}</div>
          <template v-for="item in items" :key="item.key">
            <div v-if="item.day" class="day">{{ item.day }}</div>
            <div
              v-else-if="item.isNew"
              class="notice new-divider"
              data-testid="channel-new-divider"
            >
              {{ t('messenger.channel.newDivider') }}
            </div>
            <ChannelPost v-else-if="item.post" :post="item.post" @open="read" />
          </template>
        </div>
      </div>
    </div>
  </SC_Room>
  <OrbitDialog
    v-if="reading"
    :open="true"
    placement="reader"
    :title="t('routes.post')"
    @update:open="reading = undefined"
  >
    <FeedCard :post="reading" full :autoplay-video="autoplay" @filter="reading = undefined"
      ><PostDiscussion :post="reading"
    /></FeedCard>
  </OrbitDialog>
</template>
