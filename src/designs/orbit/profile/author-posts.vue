<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { Search, X } from '@lucide/vue'
import { useAuthorPosts } from '@/features/profile/use-author-posts'
import type { AdaptedPost } from '@/types/adapted-post'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import FeedCard from '../feed/feed-card.vue'
import PostDiscussion from '../post/post-discussion.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
const props = defineProps<{ address: string; profile: UserProfile }>()
const emit = defineEmits<{ 'profile-loaded': [profile: UserProfile]; filter: [] }>()
const { t } = useI18n()
const reading = shallowRef<AdaptedPost>()
const form = ref<HTMLElement>()
const {
  draft,
  submitSearch,
  search,
  foundPosts,
  setSearchSentinel,
  allPosts,
  pinnedPost,
  authorOverride,
  shownCount,
  isLoading,
  isLoadingMore,
  error,
  hasMore,
  setLoadMoreTrigger,
  refetch,
} = useAuthorPosts(props, (p) => emit('profile-loaded', p))
const { active, loading: searching, error: searchError, hasMore: more } = search
const posts = computed(() =>
  active.value
    ? foundPosts.value
    : pinnedPost.value
      ? [pinnedPost.value, ...allPosts.value]
      : allPosts.value
)
const cards = computed(() =>
  posts.value.map((post) => {
    const author = authorOverride.value
    if (!author || (post.author.address && post.author.address !== author.address)) return post
    return { ...post, author: { ...post.author, ...author } }
  })
)
function clear() {
  draft.value = ''
  form.value?.querySelector('input')?.focus()
}
</script>
<template>
  <SC_Stream>
    <form ref="form" role="search" data-testid="profile-search-bar" @submit.prevent="submitSearch">
      <OrbitField
        v-model="draft"
        :label="t('profile.searchPlaceholder')"
        hide-label
        :placeholder="t('profile.searchPlaceholder')"
        maxlength="200"
        enterkeyhint="search"
        data-testid="profile-search"
      >
        <template #suffix>
          <OrbitButton v-if="draft" :icon-label="t('a11y.clear')" variant="ghost" @click="clear"
            ><X :size="18"
          /></OrbitButton>
          <OrbitButton type="submit" :icon-label="t('a11y.search')" variant="soft"
            ><Search :size="19"
          /></OrbitButton>
        </template>
      </OrbitField>
    </form>
    <SC_Stream :data-testid="active ? 'profile-search-results' : 'profile-feed'">
      <FeedCard
        v-for="post in cards"
        :key="post.txid || post.id"
        :post="post"
        :pinned="!active && !!pinnedPost && post.txid === pinnedPost.txid"
        @read="reading = post"
        @filter="emit('filter')"
      />
      <template v-if="active">
        <SC_Notice v-if="searchError" role="alert"
          >{{ t('profile.searchError')
          }}<OrbitButton @click="search.retry">{{
            t('profile.searchRetry')
          }}</OrbitButton></SC_Notice
        >
        <SC_Notice v-else-if="searching" role="status"
          >{{ t('profile.searching') }}<OrbitSkeleton :rows="1"
        /></SC_Notice>
        <div v-else-if="more" :ref="setSearchSentinel">
          <OrbitButton variant="soft" @click="search.loadMore">{{
            t('profile.searchMore')
          }}</OrbitButton>
        </div>
        <SC_Notice v-else role="status">{{
          t(foundPosts.length ? 'profile.searchEnd' : 'profile.searchEmpty')
        }}</SC_Notice>
      </template>
      <template v-else>
        <SC_Notice v-if="error" role="alert"
          >{{ t('profile.feedError')
          }}<OrbitButton @click="refetch">{{ t('postCard.retry') }}</OrbitButton></SC_Notice
        >
        <SC_Notice v-else-if="isLoading || isLoadingMore" role="status"
          ><span class="visually-hidden">{{ t('profile.loadingFeed') }}</span
          ><OrbitSkeleton :rows="shownCount ? 1 : 3"
        /></SC_Notice>
        <div v-else-if="hasMore" :ref="setLoadMoreTrigger" class="sentinel" />
        <SC_Notice v-else role="status">{{
          t(shownCount ? 'profile.noMorePosts' : 'profile.emptyFeed')
        }}</SC_Notice>
      </template>
    </SC_Stream>
    <OrbitDialog
      v-if="reading"
      :open="true"
      placement="reader"
      :title="t('routes.post')"
      @update:open="reading = undefined"
    >
      <FeedCard :post="reading" full @filter="emit('filter')"
        ><PostDiscussion :post="reading"
      /></FeedCard>
    </OrbitDialog>
  </SC_Stream>
</template>
