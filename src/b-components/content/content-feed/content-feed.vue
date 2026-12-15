<template>
  <SC_Feed :ref="setFeedRoot">
    <!-- Обновление протягиванием вниз (телефон): кружок выезжает за пальцем. -->
    <SC_PullIndicator
      v-if="pull.offset.value > 0 || pull.refreshing.value"
      :class="{ armed: pull.armed.value, refreshing: pull.refreshing.value }"
      :style="pullStyle"
      role="status"
      data-testid="pull-to-refresh"
      :aria-label="t('postCard.refreshFeed')"
    >
      <ReloadOutlined :spin="pull.refreshing.value" />
    </SC_PullIndicator>
    <SC_FeedHeader>
      <SC_FeedHeaderLeft>
        <SC_SidebarToggleWrap v-if="!hasDrawerMenu">
          <Button
            type="text"
            size="small"
            :title="leftSidebarCollapsed ? t('postCard.expandMenu') : t('postCard.collapseMenu')"
            @click="emit('toggle-left-sidebar')"
          >
            <MenuUnfoldOutlined v-if="leftSidebarCollapsed" :style="ICON_SIZE_MD" />
            <MenuFoldOutlined v-else :style="ICON_SIZE_MD" />
          </Button>
        </SC_SidebarToggleWrap>
        <SC_FeedTitle>{{ t('postCard.feedTitle') }}</SC_FeedTitle>
        <SC_FeedRefreshWrap>
          <Button
            type="text"
            size="small"
            :title="t('postCard.refreshFeed')"
            :loading="isLoading && allPosts.length > 0"
            @click="refreshFeed"
          >
            <template #icon>
              <ReloadOutlined :style="ICON_SIZE_SM" />
            </template>
            <span class="feed-refresh-label">{{ t('postCard.refreshFeed') }}</span>
          </Button>
        </SC_FeedRefreshWrap>
      </SC_FeedHeaderLeft>

      <SC_FeedHeaderActions>
        <Button type="primary" @click="handleCreatePost">
          <template #icon>
            <PlusOutlined />
          </template>
          {{ t('postCard.createPost') }}
        </Button>

        <SC_SidebarToggleWrap v-if="canShowRightSidebar">
          <Button
            type="text"
            size="small"
            :title="rightSidebarVisible ? t('postCard.hideSidebar') : t('postCard.showSidebar')"
            @click="emit('toggle-right-sidebar')"
          >
            <MenuUnfoldOutlined v-if="rightSidebarVisible" :style="ICON_SIZE_MD" />
            <MenuFoldOutlined v-else :style="ICON_SIZE_MD" />
          </Button>
        </SC_SidebarToggleWrap>
      </SC_FeedHeaderActions>
    </SC_FeedHeader>

    <SC_FeedContent>
      <SC_NewPostsPill v-if="newPostsCount > 0" type="button" @click="onShowNewPosts">
        <UpOutlined />
        {{ t('postCard.newPosts', { n: newPostsMore ? `${newPostsCount}+` : newPostsCount }) }}
      </SC_NewPostsPill>

      <!-- Сервисы (мини-приложения) — только над основной лентой. -->
      <MiniAppsShelf v-if="filtersStore.activeTab === 1" />

      <!-- На этом языке нода не собирает ленту страницами — посты приходят по одному. -->
      <SC_FeedNote v-if="sparse && allPosts.length > 0" role="status">
        {{ t('postCard.sparseLanguageFeed') }}
      </SC_FeedNote>

      <!-- Связи нет — на экране лента, сохранённая на устройстве. -->
      <SC_FeedNote
        v-if="savedAt !== null && allPosts.length > 0"
        role="status"
        data-testid="feed-saved-note"
      >
        {{ savedFeedText }}
        <!-- Сеть есть, а Bastyon не отвечал: повтор вручную. Без сети лента
             загрузится сама, когда соединение вернётся. -->
        <Button v-if="online" size="small" type="link" @click="refetch">
          {{ t('postCard.retry') }}
        </Button>
      </SC_FeedNote>

      <SC_FeedLoading v-if="(isLoading || isLoadingMore) && allPosts.length === 0">
        <Spin :tip="t('postCard.loadingFeed')">
          <template #indicator>
            <LoadingOutlined :style="ICON_PRIMARY_120" spin />
          </template>
        </Spin>
      </SC_FeedLoading>

      <SC_FeedError v-else-if="error && allPosts.length === 0">
        <SC_FeedErrorColumn v-if="isServerError">
          <ExclamationCircleOutlined :style="ICON_DANGER_30_MB" />
          <p>{{ t('postCard.serverUnavailable') }}</p>
          <SC_RetryButton type="primary" ghost @click="refetch">
            <template #icon><ReloadOutlined /></template>
            {{ t('postCard.refresh') }}
          </SC_RetryButton>
        </SC_FeedErrorColumn>
        <SC_FeedErrorColumn v-else>
          <ExclamationCircleOutlined :style="ICON_DANGER_30_MB" />
          <p>{{ feedErrorText(error) }}</p>
          <SC_RetryButton type="primary" ghost @click="refetch">
            <template #icon><ReloadOutlined /></template>
            {{ t('postCard.retry') }}
          </SC_RetryButton>
        </SC_FeedErrorColumn>
      </SC_FeedError>
      <template v-else-if="allPosts && allPosts.length > 0">
        <PostCard
          v-for="post in renderedHead"
          :key="`post-${post.id}`"
          :ref="(el) => observeHighlight(el, post)"
          v-memo="[post.id, post.likes, post.comments, post.shares]"
          :post="post"
          in-feed
          @like="handleLike"
          @comment="handleComment"
          @share="handleShare"
        />
        <!-- Конец подборки «новое от подписок»: дальше общая лента. -->
        <SC_SubscriptionsDivider
          v-if="dividerRendered"
          :ref="setDividerEl"
          data-testid="feed-subscriptions-divider"
        >
          <span>{{ t('postCard.subscriptionsDividerCaption') }}</span>
          <Button size="small" @click="openSubscriptions">
            {{ t('postCard.subscriptionsDividerButton') }}
          </Button>
        </SC_SubscriptionsDivider>
        <PostCard
          v-for="(post, index) in renderedTail"
          :key="`${post.isBoosted ? 'boosted' : 'post'}-${post.id || index}`"
          v-memo="[post.id, post.likes, post.comments, post.shares, post.isBoosted]"
          :post="post"
          :boosted="post.isBoosted"
          in-feed
          @like="handleLike"
          @comment="handleComment"
          @share="handleShare"
        />
        <!-- Триггер для lazy-loading с минимальной высотой.
             Остаётся обычным <div>: ref напрямую отдаёт DOM-узел для
             IntersectionObserver (styled-компонент вернул бы инстанс). -->
        <div :ref="setLoadMoreTrigger" :style="{ height: '1px', width: '100%' }" />
        <SC_FeedLoadingMore v-if="isLoadingMore">
          <Spin size="small" :tip="t('postCard.loading')">
            <template #indicator>
              <LoadingOutlined :style="ICON_PRIMARY_24" spin />
            </template>
          </Spin>
        </SC_FeedLoadingMore>
        <!-- Ошибка ДОГРУЗКИ страницы: лента остаётся на экране, под ней —
             причина и кнопка повтора (V35). -->
        <SC_FeedError v-else-if="loadMoreError">
          <SC_FeedErrorColumn>
            <p>{{ loadMoreError }}</p>
            <SC_RetryButton type="primary" ghost @click="retryLoadMore">
              <template #icon><ReloadOutlined /></template>
              {{ t('postCard.retry') }}
            </SC_RetryButton>
          </SC_FeedErrorColumn>
        </SC_FeedError>
        <SC_FeedHiddenPause v-else-if="hiddenPaused" data-testid="feed-reputation-paused">
          <p>{{ hiddenPausedText }}</p>
          <Button size="small" @click="continueHidden">{{
            t('postCard.reputationContinue')
          }}</Button>
        </SC_FeedHiddenPause>
        <SC_FeedEnd
          v-else-if="!hasMore && allPosts.length > 0 && !isFavoritesTab && savedAt === null"
        >
          <p>{{ t('postCard.allPostsLoaded') }}</p>
        </SC_FeedEnd>
      </template>
      <!-- «Пусто» только после того, как ответ разобран: иначе мигает между
           окончанием загрузки и раскладкой постов. -->
      <!-- Порог репутации скрыл всё, что лента успела просмотреть. -->
      <SC_FeedHiddenPause v-else-if="hiddenPaused" data-testid="feed-reputation-paused">
        <p>{{ hiddenPausedText }}</p>
        <Button size="small" @click="continueHidden">{{ t('postCard.reputationContinue') }}</Button>
      </SC_FeedHiddenPause>
      <Empty v-else-if="!isLoading && hasSettled" :description="emptyText" />
    </SC_FeedContent>

    <ScrollToTop />
  </SC_Feed>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useModalStore } from '@/stores'
import { feedErrorText } from '@/composables/use-infinite-feed'
import { useFeedStream } from '@/features/feed/use-feed-stream'
import {
  ICON_PRIMARY_24,
  ICON_PRIMARY_120,
  ICON_SIZE_MD,
  ICON_SIZE_SM,
  ICON_DANGER_30_MB,
} from '@/styles/icon-styles'
import {
  PlusOutlined,
  ExclamationCircleOutlined,
  LoadingOutlined,
  ReloadOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  UpOutlined,
} from '@/components/icons'
import { isMobile } from '@mobile/utils/platform'
import { useViewport } from '@/composables/use-viewport'
import PostCard from '@/b-components/content/post-card/post-card.vue'
import ScrollToTop from '@/b-components/content/scroll-to-top/scroll-to-top.vue'
import MiniAppsShelf from '@/mini-apps/ui/mini-apps-shelf.vue'
import Button from '@/components/button/button.vue'
import Spin from '@/components/spin/spin.vue'
import Empty from '@/components/empty/empty.vue'
import {
  SC_Feed,
  SC_FeedHeader,
  SC_FeedHeaderLeft,
  SC_FeedHeaderActions,
  SC_SidebarToggleWrap,
  SC_FeedTitle,
  SC_FeedContent,
  SC_FeedLoading,
  SC_FeedError,
  SC_FeedLoadingMore,
  SC_FeedEnd,
  SC_FeedHiddenPause,
  SC_FeedRefreshWrap,
  SC_FeedErrorColumn,
  SC_RetryButton,
  SC_NewPostsPill,
  SC_SubscriptionsDivider,
  SC_FeedNote,
  SC_PullIndicator,
} from './styled'

withDefaults(
  defineProps<{
    rightSidebarVisible?: boolean
    leftSidebarCollapsed?: boolean
  }>(),
  { rightSidebarVisible: true, leftSidebarCollapsed: false }
)

const emit = defineEmits<{
  'toggle-right-sidebar': []
  'toggle-left-sidebar': []
}>()

const { t } = useI18n()
const modalStore = useModalStore()
const router = useRouter()
const { hasDrawerMenu, canShowRightSidebar } = useViewport()
const {
  filtersStore,
  setFeedRoot,
  pull,
  pullStyle,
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
  handleLike,
  handleComment,
  handleShare,
  isServerError,
  isFavoritesTab,
  emptyText,
  hiddenPausedText,
} = useFeedStream()

function handleCreatePost(): void {
  // На телефоне — страница композера во весь экран: модалка там тесная. Раньше
  // здесь открывалась камера и показывала снимок, а до редактора дело не
  // доходило — написать пост из ленты на телефоне было нельзя.
  if (isMobile()) {
    void router.push({ name: 'compose' })
    return
  }
  modalStore.openPostComposerModal()
}
</script>
