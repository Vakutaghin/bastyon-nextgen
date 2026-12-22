<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRight, RefreshCw } from '@lucide/vue'
import { useRecentComments } from '@/features/feed/use-recent-comments'
import { useTorMedia } from '@/composables/use-tor-media'
import { useCommentsStore } from '@/stores/comments-store'
import { usePostsStore } from '@/stores/posts-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { isTxid } from '@/helpers/content/txid'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Panel } from '../layout/panels.styled'
import { SC_Recent } from './aside.styled'
defineEmits<{ dismiss: [] }>()
const { t } = useI18n()
const store = useCommentsStore()
const relations = useUserRelationsStore()
const posts = usePostsStore()
const { imageBlocked } = useTorMedia()
const { displayComments, isLoading, isFetching, isError, refetch } = useRecentComments(
  (c) =>
    isTxid(c.postid) &&
    isTxid(c.id) &&
    !posts.isPostDeleted(c.postid) &&
    !relations.isBlocked(c.address) &&
    !store.deletedCommentIds[c.id]
)
const comments = computed(() =>
  displayComments.value.map((item) => ({
    ...item,
    message: store.editedMessages[item.id] ?? item.message,
    avatar: imageBlocked.value ? null : safeHttpImageUrl(item.authorAvatar),
    to: {
      name: 'post',
      params: { txid: item.postid },
      query: { commentid: item.id, parentid: isTxid(item.parentid) ? item.parentid : undefined },
    },
  }))
)
</script>
<template>
  <SC_Panel aria-labelledby="orbit-recent">
    <header>
      <h2 id="orbit-recent">{{ t('sidebar.lastComments') }}</h2>
      <OrbitButton
        variant="ghost"
        :icon-label="t('comments.refresh') + ' - ' + t('sidebar.lastComments')"
        :title="t('comments.refresh')"
        :busy="isFetching"
        @click="refetch()"
        ><RefreshCw :size="17"
      /></OrbitButton>
    </header>
    <OrbitSkeleton v-if="isLoading" :rows="2" />
    <SC_Recent v-else>
      <div v-if="isError" role="alert">
        {{ t('chat.loadFailed') }}
        <OrbitButton variant="soft" :busy="isFetching" @click="refetch()">{{
          t('postCard.retry')
        }}</OrbitButton>
      </div>
      <small v-else-if="!comments.length">{{ t('sidebar.noComments') }}</small>
      <router-link v-for="item in comments" :key="item.id" :to="item.to" @click="$emit('dismiss')">
        <b
          >{{ item.authorName.charAt(0)
          }}<img
            v-if="item.avatar"
            :src="item.avatar"
            loading="lazy"
            referrerpolicy="no-referrer"
            alt=""
            @error="($event.target as HTMLImageElement).hidden = true"
        /></b>
        <span
          ><strong
            >{{ item.authorName }}
            <template v-if="item.toName"
              ><ArrowRight :size="12" /> {{ item.toName }}</template
            ></strong
          >
          <span dir="auto">{{ item.message }}</span></span
        >
      </router-link>
    </SC_Recent>
  </SC_Panel>
</template>
