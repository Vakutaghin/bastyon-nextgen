<template>
  <SC_SearchWork class="adj" :class="{ 'has-drawer': hasDrawerMenu }">
    <SidebarLeft v-if="!hasDrawerMenu" :collapsed="leftSidebarCollapsed" />

    <SC_SearchMainContent>
      <SC_SearchPage>
        <!-- В компактной шапке нет поиска, поле переносится на страницу. -->
        <SC_MobileSearch v-if="mobile">
          <HeaderSearch :autofocus="!queryRaw" />
        </SC_MobileSearch>
        <SC_Header>
          <SC_QueryTitle v-if="isTagFilterMode">
            {{ t('search.feedByTags', { tags: tagList.map((t) => '#' + t).join(' ') }) }}
          </SC_QueryTitle>
          <SC_QueryTitle v-else-if="query">{{ t('search.queryTitle', { query }) }}</SC_QueryTitle>
          <template v-else>
            <SC_QueryTitle class="visually-hidden">{{ t('search.title') }}</SC_QueryTitle>
            <SC_QueryHint>{{ t('search.hint') }}</SC_QueryHint>
          </template>
        </SC_Header>

        <SC_Tabs v-if="query && visibleTabs.length > 1">
          <SC_Tab
            v-for="tab in visibleTabs"
            :key="tab.key"
            :active="activeType === tab.key"
            type="button"
            @click="setType(tab.key)"
          >
            {{ t(tab.labelKey) }}
          </SC_Tab>
        </SC_Tabs>

        <SC_LoadingState v-if="query && isFetching && !hasResults">
          {{ t('search.loading') }}
        </SC_LoadingState>

        <SC_Empty v-else-if="query && !failed && !isFetching && !hasResults && !canLoadMore">
          {{ t('search.nothingFound', { query }) }}
        </SC_Empty>

        <template v-else-if="query">
          <SC_ResultsList v-if="activeType === 'users'">
            <SC_ResultItem
              v-for="u in usersResults"
              :key="u.address"
              @click="openProfile(u.address)"
            >
              <UserMark :mark="userMarkOf(u.address, u)" :size="16">
                <SC_Avatar>
                  <img
                    v-if="avatarOf(u)"
                    :src="avatarOf(u)!"
                    :alt="u.name || u.address"
                    loading="lazy"
                    decoding="async"
                  />
                  <template v-else>{{ initialOf(u.name, u.address) }}</template>
                </SC_Avatar>
              </UserMark>
              <SC_ItemBody>
                <SC_ItemTitle>{{ u.name || u.address }}</SC_ItemTitle>
                <SC_ItemSubtitle v-if="reputationOf(u)">{{ reputationOf(u) }}</SC_ItemSubtitle>
              </SC_ItemBody>
            </SC_ResultItem>
          </SC_ResultsList>

          <SC_ResultsList v-else-if="activeType === 'tags'">
            <SC_ResultItem v-for="tag in tagsResults" :key="tag.tag" @click="goTagSearch(tag.tag)">
              <SC_ItemBody>
                <SC_ItemTitle>
                  #{{ tag.tag }}
                  <SC_TagBadge>{{
                    t('search.postsCount', { n: tag.count }, tag.count)
                  }}</SC_TagBadge>
                </SC_ItemTitle>
              </SC_ItemBody>
            </SC_ResultItem>
          </SC_ResultsList>

          <SC_ResultsList v-else>
            <PostCard
              v-for="(p, i) in adaptedPosts"
              :key="p.txid || p.hash || i"
              :post="p"
              in-feed
            />
          </SC_ResultsList>

          <SC_LoadMoreWrapper v-if="failed" role="alert">
            {{ t('profile.searchError') }}
            <SC_LoadMore type="button" :disabled="isFetching" @click="retry">{{
              t('postCard.retry')
            }}</SC_LoadMore>
          </SC_LoadMoreWrapper>
          <SC_LoadMoreWrapper v-else-if="canLoadMore">
            <SC_LoadMore type="button" :disabled="isFetching" @click="loadMore">
              {{ isFetching ? t('search.loading') : t('search.loadMore') }}
            </SC_LoadMore>
          </SC_LoadMoreWrapper>
        </template>
      </SC_SearchPage>
    </SC_SearchMainContent>
  </SC_SearchWork>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import { useSearchPage } from '@/features/search/use-search-page'
import UserMark from '@/components/user-mark'
import { userMarkOf } from '@/services/user-marks'
import PostCard from '@/b-components/content/post-card/post-card.vue'
import SidebarLeft from '@/b-components/sidebar/sidebar-left/sidebar-left.vue'
import { settingsAPI } from '@/db/apis/settings-api'
import { useViewport } from '@/composables/use-viewport'
import HeaderSearch from '@/b-components/header/header-search/header-search.vue'
import {
  SC_SearchWork,
  SC_SearchMainContent,
  SC_SearchPage,
  SC_MobileSearch,
  SC_Header,
  SC_QueryTitle,
  SC_QueryHint,
  SC_Tabs,
  SC_Tab,
  SC_ResultsList,
  SC_ResultItem,
  SC_Avatar,
  SC_ItemBody,
  SC_ItemTitle,
  SC_ItemSubtitle,
  SC_TagBadge,
  SC_LoadMoreWrapper,
  SC_LoadMore,
  SC_Empty,
  SC_LoadingState,
} from './search-page.styled'
const SETTING_KEY_LEFT_SIDEBAR_COLLAPSED = 'bastyonLeftSidebarCollapsed'

const { t } = useI18n()
const {
  queryRaw,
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
  reputationOf,
} = useSearchPage()
const { isMobileOrTablet: mobile, hasDrawerMenu } = useViewport()
const leftSidebarCollapsed = ref(false)

// Подхватываем то же состояние, что использует home-page, чтобы сайдбар
// был единообразным на всех страницах.
onMounted(async () => {
  try {
    const value = await settingsAPI.get(SETTING_KEY_LEFT_SIDEBAR_COLLAPSED)
    if (value !== undefined) {
      leftSidebarCollapsed.value = value === true
    }
  } catch (e) {
    console.error('Failed to load left sidebar setting:', e)
  }
})

/** Аватар пользователя из результатов поиска — через общий резолвер (S58). */
function avatarOf(u: unknown): string | null {
  return resolveAvatarUrl(u as Record<string, unknown>) ?? null
}

function initialOf(name?: string, address?: string): string {
  const src = name || address || '?'
  return src[0]!.toUpperCase()
}
</script>
