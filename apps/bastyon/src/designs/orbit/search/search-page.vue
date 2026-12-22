<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Hash, Search, Pencil } from '@lucide/vue'
import { useHistoryNav } from '@/composables/use-history-nav'
import { useSearchPage } from '@/features/search/use-search-page'
import { useFeedPage } from '../feed/use-feed-page'
import OrbitShell from '../layout/orbit-shell.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import FeedAside from '../feed/feed-aside.vue'
import FeedFilters from '../feed/feed-filters.vue'
import FeedCard from '../feed/feed-card.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import GlobalSearch from './global-search.vue'
import UserRow from './user-row.vue'
import SearchRow from './search-row.vue'
import { SC_Box } from './styled'

const { t } = useI18n()
const { canBack, go } = useHistoryNav()
const { state, dialog, command } = useFeedPage(true)
const {
  query,
  isTagFilterMode,
  tagList,
  visibleTabs,
  activeType,
  setType,
  usersResults,
  tagsResults,
  adaptedPosts,
  isFetching,
  failed,
  retry,
  hasResults,
  canLoadMore,
  loadMore,
  openProfile,
  goTagSearch,
} = useSearchPage()
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #right="{ close }"
      ><FeedAside
        @dismiss="close"
        @top="command('topAccounts')"
        @tags="dialog = 'tags'"
        @filter="command('feed')"
    /></template>
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions
      ><OrbitButton variant="soft" @click="canBack ? go('back') : command('feed')"
        ><ArrowLeft :size="17" />{{
          t(canBack ? 'header.back' : 'sidebarData.tabs.feed')
        }}</OrbitButton
      ></template
    >
    <template #default="{ openSearch }">
      <SC_Stream data-testid="search-results">
        <SC_Box>
          <button type="button" class="edit" @click="openSearch()">
            <Search :size="19" /><span>{{
              isTagFilterMode
                ? t('search.feedByTags', { tags: tagList.map((x) => '#' + x).join(' ') })
                : query || t('search.hint')
            }}</span
            ><Pencil :size="16" />
          </button>
          <nav v-if="query && visibleTabs.length > 1" :aria-label="t('search.title')">
            <button
              v-for="tab in visibleTabs"
              :key="tab.key"
              type="button"
              :aria-pressed="activeType === tab.key"
              @click="setType(tab.key)"
            >
              {{ t(tab.labelKey) }}
            </button>
          </nav>
        </SC_Box>
        <SC_Box v-if="usersResults.length">
          <UserRow
            v-for="user in usersResults"
            :key="user.address"
            :user="user"
            @click="openProfile(user.address)"
          />
        </SC_Box>
        <SC_Box v-if="tagsResults.length">
          <SearchRow
            v-for="tag in tagsResults"
            :key="tag.tag"
            :title="'#' + tag.tag"
            :detail="t('search.postsCount', { n: tag.count }, tag.count)"
            @click="goTagSearch(tag.tag)"
            ><template #icon><Hash :size="18" /></template
          ></SearchRow>
        </SC_Box>
        <FeedCard
          v-for="post in adaptedPosts"
          :key="post.txid || post.id"
          :post="post"
          @filter="command('feed')"
          @read="$router.push({ name: 'post', params: { txid: post.txid || post.hash } })"
        />
        <SC_Notice v-if="isFetching" role="status"
          ><span class="visually-hidden">{{ t('search.loading') }}</span
          ><OrbitSkeleton :rows="hasResults ? 1 : 2"
        /></SC_Notice>
        <SC_Notice v-else-if="failed" role="alert"
          >{{ t('profile.searchError')
          }}<OrbitButton @click="retry">{{ t('postCard.retry') }}</OrbitButton></SC_Notice
        >
        <OrbitButton v-else-if="canLoadMore" variant="soft" @click="loadMore">{{
          t('search.loadMore')
        }}</OrbitButton>
        <SC_Notice v-else-if="query && !hasResults" role="status">{{
          t('search.nothingFound', { query })
        }}</SC_Notice>
      </SC_Stream>
      <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
    </template>
  </OrbitShell>
</template>
