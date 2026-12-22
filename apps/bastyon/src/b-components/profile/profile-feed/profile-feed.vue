<template>
  <SC_ProfileFeed>
    <!-- Поиск по постам автора: слова — в адресе (`?q=`), с ним возвращаются
         со страницы поста к той же выдаче. -->
    <SC_SearchBar data-testid="profile-search-bar">
      <InputSearch
        v-model:value="draft"
        :placeholder="t('profile.searchPlaceholder')"
        :maxlength="200"
        allow-clear
        data-testid="profile-search"
        @search="submitSearch"
      />
    </SC_SearchBar>

    <div v-if="search.active.value" data-testid="profile-search-results">
      <SC_FeedContent>
        <PostCard
          v-for="post in foundPosts"
          :key="`found-${post.txid}`"
          :post="post"
          :author-override="authorOverride"
          in-feed
        />
      </SC_FeedContent>

      <SC_LoadMoreTrigger :ref="setSearchSentinel">
        <SC_LoadingSpinner v-if="search.loading.value">
          <Spin :tip="t('profile.searching')">
            <template #indicator>
              <LoadingOutlined class="profile-icon" spin />
            </template>
          </Spin>
        </SC_LoadingSpinner>
        <SC_ErrorMessage v-else-if="search.error.value">
          {{ t('profile.searchError') }}
          <Button size="small" @click="search.retry">{{ t('profile.searchRetry') }}</Button>
        </SC_ErrorMessage>
        <Button v-else-if="search.hasMore.value" @click="search.loadMore">
          {{ t('profile.searchMore') }}
        </Button>
        <SC_EmptyFeed v-else-if="foundPosts.length === 0">
          {{ t('profile.searchEmpty') }}
        </SC_EmptyFeed>
        <SC_NoMorePosts v-else>{{ t('profile.searchEnd') }}</SC_NoMorePosts>
      </SC_LoadMoreTrigger>
    </div>

    <!-- Лента остаётся на месте, пока ищут: сбросили поиск — та же прокрутка. -->
    <div v-show="!search.active.value">
      <SC_ErrorMessage v-if="error">
        {{ t('profile.feedError') }}
        <Button size="small" @click="refetch">{{ t('postCard.retry') }}</Button>
      </SC_ErrorMessage>

      <SC_FeedContent>
        <PostCard
          v-if="pinnedPost"
          :key="`pinned-${pinnedPost.txid}`"
          :post="pinnedPost"
          :author-override="authorOverride"
          pinned
          in-feed
        />
        <PostCard
          v-for="post in allPosts"
          :key="post.txid"
          :post="post"
          :author-override="authorOverride"
          in-feed
        />
      </SC_FeedContent>

      <SC_InitialLoading v-if="isLoading && shownCount === 0">
        <Spin :tip="t('profile.loadingFeed')">
          <template #indicator>
            <LoadingOutlined class="profile-icon" spin />
          </template>
        </Spin>
      </SC_InitialLoading>

      <SC_LoadMoreTrigger v-else :ref="setLoadMoreTrigger">
        <SC_LoadingSpinner v-if="isLoadingMore || isLoading">
          <Spin :tip="t('profile.loading')">
            <template #indicator>
              <LoadingOutlined class="profile-icon" spin />
            </template>
          </Spin>
        </SC_LoadingSpinner>
        <SC_NoMorePosts v-else-if="!hasMore && shownCount > 0">
          {{ t('profile.noMorePosts') }}
        </SC_NoMorePosts>
        <SC_EmptyFeed v-else-if="!hasMore && shownCount === 0">
          {{ t('profile.emptyFeed') }}
        </SC_EmptyFeed>
      </SC_LoadMoreTrigger>
    </div>

    <ScrollToTop />
  </SC_ProfileFeed>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { LoadingOutlined } from '@/components/icons'
import PostCard from '@/b-components/content/post-card/post-card.vue'
import ScrollToTop from '@/b-components/content/scroll-to-top/scroll-to-top.vue'
import Spin from '@/components/spin/spin.vue'
import Button from '@/components/button/button.vue'
import InputSearch from '@/components/input-search/input-search.vue'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import { useAuthorPosts } from '@/features/profile/use-author-posts'
import {
  SC_ProfileFeed,
  SC_SearchBar,
  SC_FeedContent,
  SC_LoadMoreTrigger,
  SC_LoadingSpinner,
  SC_NoMorePosts,
  SC_EmptyFeed,
  SC_ErrorMessage,
  SC_InitialLoading,
} from './styled'

const props = defineProps<{
  address: string
  profile?: UserProfile | null
  /** Язык контента для getprofilefeed: '' — все языки, 'ru'/'en' и т.д. Если не задан, используется 'ru'. */
  lang?: string
}>()

const emit = defineEmits<{ 'profile-loaded': [profile: UserProfile] }>()

const { t } = useI18n()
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
} = useAuthorPosts(props, (profile) => emit('profile-loaded', profile))
</script>
