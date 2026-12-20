<script setup lang="ts">
import { shallowRef } from 'vue'
import type { AdaptedPost } from '@/types/adapted-post'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { useI18n } from 'vue-i18n'
import { Ban, Hash, Layers, Plus, RefreshCw, SlidersHorizontal, X } from '@lucide/vue'
import { useFeedStream } from '@/features/feed/use-feed-stream'
import { feedErrorText } from '@/composables/use-infinite-feed'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import FeedFilters from './feed-filters.vue'
import PostDiscussion from '../post/post-discussion.vue'
import OfflineBanner from '../downloads/offline-banner.vue'
import FeedCard from './feed-card.vue'
import { useFeedPage } from './use-feed-page'
import { SC_Create } from '../layout/panels.styled'
import ServicesShelf from './services-shelf.vue'
import FeedAside from './feed-aside.vue'
import PkoinWidget from './pkoin-widget.vue'
import { SC_Stream, SC_Filters, SC_Chips, SC_Notice } from './styled'

const { t } = useI18n()
const reading = shallowRef<AdaptedPost>()
const { state, dialog, command, selected, count, languages } = useFeedPage()
const {
  filtersStore: filters,
  setFeedRoot,
  pull,
  allPosts,
  isLoading,
  hasSettled,
  isLoadingMore,
  error,
  hasMore,
  loadMoreError,
  retryLoadMore,
  setLoadMoreTrigger,
  refetch,
  newPostsCount,
  newPostsMore,
  sparse,
  hiddenPaused,
  continueHidden,
  savedAt,
  online,
  savedFeedText,
  refreshFeed,
  openSubscriptions,
  setDividerEl,
  observeHighlight,
  renderedHead,
  renderedTail,
  dividerRendered,
  onShowNewPosts,
  isServerError,
  isFavoritesTab,
  emptyText,
  hiddenPausedText,
} = useFeedStream()
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #title
      ><OrbitButton
        variant="ghost"
        :icon-label="t('postCard.refreshFeed')"
        :busy="isLoading || pull.refreshing.value"
        @click="refreshFeed"
        ><RefreshCw :size="18" /></OrbitButton
    ></template>
    <template #actions
      ><SC_Create
        ><OrbitButton :aria-label="t('postCard.createPost')" @click="command('compose')"
          ><Plus :size="20" /><span>{{ t('postCard.createPost') }}</span></OrbitButton
        ></SC_Create
      ></template
    >
    <template #right="{ close }"
      ><FeedAside @dismiss="close" @top="command('topAccounts')" @tags="dialog = 'tags'">
        <template #market><PkoinWidget /></template>
      </FeedAside>
    </template>
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <SC_Stream :ref="setFeedRoot">
      <OfflineBanner />
      <SC_Filters>
        <button type="button" @click="dialog = 'categories'">
          <Layers :size="18" />{{ t('sidebar.categories')
          }}<b v-if="selected.length">{{ selected.length }}</b>
        </button>
        <button type="button" @click="dialog = 'tags'">
          <Hash :size="18" />{{ t('search.tabTags')
          }}<b v-if="filters.selectedTags.length">{{ filters.selectedTags.length }}</b>
        </button>
        <button
          type="button"
          :aria-label="t('settings.layout.blockFeedSettings')"
          @click="dialog = 'feedSettings'"
        >
          <SlidersHorizontal :size="18" />{{ languages }}
        </button>
      </SC_Filters>
      <SC_Chips v-if="count">
        <button
          v-for="item in selected"
          :key="item.id"
          type="button"
          :data-excluded="item.excluded"
          :aria-label="
            t(item.excluded ? 'sidebar.restoreCategory' : 'sidebar.resetFilter') + ' ' + item.label
          "
          @click="
            item.excluded
              ? filters.toggleCategoryExclusion(item.id)
              : filters.toggleCategorySelection(item.id)
          "
        >
          <Ban v-if="item.excluded" :size="15" />{{ item.label }}<X :size="15" />
        </button>
        <button
          v-if="filters.matchAllTags && filters.selectedTags.length"
          type="button"
          aria-pressed="true"
          @click="dialog = 'tags'"
        >
          {{ t('sidebar.allTags') }}
        </button>
        <button
          v-for="tag in filters.selectedTags"
          :key="'tag:' + tag"
          type="button"
          @click="filters.toggleTag(tag)"
        >
          #{{ tag }}<X :size="15" />
        </button>
      </SC_Chips>
      <ServicesShelf v-if="state.active === 'feed'" />
      <SC_Notice v-if="pull.offset.value > 0 || pull.refreshing.value" role="status"
        ><RefreshCw :size="20" />{{ t('postCard.refreshFeed') }}</SC_Notice
      >
      <OrbitButton v-if="newPostsCount" @click="onShowNewPosts">{{
        t('postCard.newPosts', { n: newPostsMore ? newPostsCount + '+' : newPostsCount })
      }}</OrbitButton>
      <SC_Notice v-if="sparse && allPosts.length" role="status">{{
        t('postCard.sparseLanguageFeed')
      }}</SC_Notice>
      <SC_Notice
        v-if="savedAt !== null && allPosts.length"
        role="status"
        data-testid="feed-saved-note"
        >{{ savedFeedText
        }}<OrbitButton v-if="online" variant="soft" @click="refetch">{{
          t('postCard.retry')
        }}</OrbitButton></SC_Notice
      >
      <SC_Notice v-if="(isLoading || isLoadingMore) && !allPosts.length" role="status"
        ><span class="visually-hidden">{{ t('postCard.loadingFeed') }}</span
        ><OrbitSkeleton
      /></SC_Notice>
      <SC_Notice v-else-if="error && !allPosts.length" role="alert"
        >{{ isServerError ? t('postCard.serverUnavailable') : feedErrorText(error)
        }}<OrbitButton @click="refetch">{{ t('postCard.retry') }}</OrbitButton></SC_Notice
      >
      <template v-else>
        <FeedCard
          v-for="post in renderedHead"
          :key="'head:' + post.id"
          :ref="(el) => observeHighlight(el, post)"
          :post="post"
          @read="reading = post"
        />
        <SC_Notice v-if="dividerRendered" :ref="setDividerEl"
          >{{ t('postCard.subscriptionsDividerCaption')
          }}<OrbitButton @click="openSubscriptions">{{
            t('postCard.subscriptionsDividerButton')
          }}</OrbitButton></SC_Notice
        >
        <FeedCard
          v-for="post in renderedTail"
          :key="(post.isBoosted ? 'boost:' : 'post:') + post.id"
          :post="post"
          @read="reading = post"
          :boosted="post.isBoosted"
        />
        <div v-if="allPosts.length" :ref="setLoadMoreTrigger" class="sentinel" />
        <OrbitSkeleton v-if="isLoadingMore" :rows="1" />
        <SC_Notice v-else-if="loadMoreError" role="alert"
          >{{ loadMoreError
          }}<OrbitButton @click="retryLoadMore">{{ t('postCard.retry') }}</OrbitButton></SC_Notice
        >
        <SC_Notice v-else-if="hiddenPaused"
          >{{ hiddenPausedText
          }}<OrbitButton @click="continueHidden">{{
            t('postCard.reputationContinue')
          }}</OrbitButton></SC_Notice
        >
        <SC_Notice v-else-if="!allPosts.length && hasSettled" role="status">{{
          emptyText
        }}</SC_Notice>
        <SC_Notice v-else-if="!hasMore && allPosts.length && !isFavoritesTab && savedAt === null">{{
          t('postCard.allPostsLoaded')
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
      <FeedCard :post="reading" full @filter="reading = undefined"
        ><PostDiscussion :post="reading"
      /></FeedCard>
    </OrbitDialog>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
