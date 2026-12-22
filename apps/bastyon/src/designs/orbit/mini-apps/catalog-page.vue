<script setup lang="ts">
import { Search, ShieldCheck, Plus } from '@lucide/vue'
import { useMiniAppsGrid } from '@/features/mini-apps/use-mini-apps-grid'
import { useFeedPage } from '../feed/use-feed-page'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitLoader from '../loader/orbit-loader.vue'
import TopicLink from '../help/topic-link.vue'
import Sideload from './sideload.vue'
import AppCard from './app-card.vue'
import { SC_Catalog } from './styled'
const { state, command, dialog } = useFeedPage(true)
const {
  builtIn,
  refresh,
  userErrorText,
  t,
  favStore,
  shelfStore,
  sideloadOpen,
  search,
  hasMore,
  isLoading,
  isLoadingMore,
  loadMoreFailed,
  error,
  loadMore,
  activeCategory,
  availableCategories,
  toggleCategory,
  localDescription,
  filteredLocal,
  filteredRemote,
  nothingShown,
  openInstalled,
  openRemote,
  toggleFavInstalled,
  askRemove,
  toggleFavRemote,
} = useMiniAppsGrid()
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #title><TopicLink topic="mini-apps" /></template>
    <SC_Catalog>
      <section class="intro">
        <p>{{ t('miniapps.pageLead') }}</p>
        <OrbitField
          v-model="search"
          type="search"
          hide-label
          :label="t('miniapps.searchPlaceholder')"
          :placeholder="t('miniapps.searchPlaceholder')"
        >
          <template #prefix><Search :size="18" /></template>
        </OrbitField>
        <div v-if="availableCategories.length" class="filters">
          <OrbitButton
            :variant="!activeCategory ? 'primary' : 'soft'"
            :aria-pressed="!activeCategory"
            @click="activeCategory = null"
            >{{ t('miniapps.allCategories') }}</OrbitButton
          >
          <OrbitButton
            v-for="id in availableCategories"
            :key="id"
            :aria-pressed="id === activeCategory"
            :variant="id === activeCategory ? 'primary' : 'soft'"
            @click="toggleCategory(id)"
            >{{ t(`miniapps.categories.${id}`) }}</OrbitButton
          >
        </div>
        <div class="tools-row">
          <OrbitButton variant="ghost" @click="sideloadOpen = true"
            ><Plus :size="17" />{{ t('miniapps.sideloadButton') }}</OrbitButton
          >
          <RouterLink v-if="state.account" to="/settings?tab=appPermissions"
            ><ShieldCheck :size="17" />{{ t('settings.tabs.appPermissions') }}</RouterLink
          >
          <OrbitButton
            v-if="shelfStore.hidden"
            variant="soft"
            @click="shelfStore.setHidden(false)"
            >{{ t('miniapps.shelfShowAgain') }}</OrbitButton
          >
        </div>
      </section>
      <p v-if="error" role="alert">
        {{
          t('miniapps.catalogLoadFailed', {
            message: userErrorText(error, t('common.networkUnavailable')),
          })
        }}
        <OrbitButton @click="refresh">{{ t('miniapps.retryCatalog') }}</OrbitButton>
      </p>
      <template v-if="filteredLocal.length">
        <h2>{{ t('miniapps.sectionLocal') }}</h2>
        <div class="grid">
          <AppCard
            v-for="app in filteredLocal"
            :key="app.manifest.id"
            :name="app.manifest.name"
            :description="localDescription(app)"
            :icon="app.icon"
            removable
            :favorite="favStore.isFavorite(app.manifest.id)"
            @open="openInstalled(app.manifest.id)"
            @toggle="toggleFavInstalled(app)"
            @remove="askRemove(app)"
          />
        </div>
      </template>
      <template v-if="builtIn || filteredRemote.length || loadMoreFailed">
        <h2>{{ t('miniapps.sectionPopular') }}</h2>
        <div class="grid">
          <AppCard
            v-if="builtIn"
            built-in
            :name="builtIn.name"
            :description="builtIn.description"
            :icon="builtIn.icon"
            :favorite="false"
            @open="openInstalled(builtIn.id)"
          />
          <AppCard
            v-for="entry in filteredRemote"
            :key="entry.id"
            :name="entry.name"
            :description="entry.description"
            :icon="entry.icon"
            :favorite="favStore.isFavorite(entry.id)"
            @open="openRemote(entry)"
            @toggle="toggleFavRemote(entry)"
          />
        </div>
      </template>
      <div
        v-if="hasMore && !loadMoreFailed && !isLoading"
        class="sentinel"
        ref="loadMoreSentinel"
        data-testid="miniapps-load-more-sentinel"
        aria-hidden="true"
      />
      <OrbitButton v-if="loadMoreFailed" :busy="isLoading" @click="loadMore">{{
        t('miniapps.loadMore')
      }}</OrbitButton>
      <OrbitLoader v-else-if="isLoading || isLoadingMore" />
      <p role="status" v-else-if="nothingShown && !error">
        {{ t(search || activeCategory ? 'miniapps.nothingFound' : 'miniapps.catalogEmpty') }}
      </p>
    </SC_Catalog>
    <Sideload :open="sideloadOpen" @close="sideloadOpen = false" />
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
