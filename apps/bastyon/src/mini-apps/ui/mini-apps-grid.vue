<template>
  <div>
    <SC_Search>
      <InputSearch v-model:value="search" :placeholder="t('miniapps.searchPlaceholder')" />
    </SC_Search>

    <SC_Categories v-if="availableCategories.length > 0">
      <SC_CategoryChip
        :class="{ active: activeCategory === null }"
        type="button"
        @click="activeCategory = null"
      >
        {{ t('miniapps.allCategories') }}
      </SC_CategoryChip>
      <SC_CategoryChip
        v-for="id in availableCategories"
        :key="id"
        :class="{ active: activeCategory === id }"
        type="button"
        @click="toggleCategory(id)"
      >
        {{ t(`miniapps.categories.${id}`) }}
      </SC_CategoryChip>
    </SC_Categories>

    <SC_Error v-if="error">
      {{
        t('miniapps.catalogLoadFailed', {
          message: userErrorText(error, t('common.networkUnavailable')),
        })
      }}
      <SC_LoadMoreBtn type="button" @click="refresh">{{
        t('miniapps.retryCatalog')
      }}</SC_LoadMoreBtn>
    </SC_Error>

    <!-- Каталог из RPC getapps, сначала популярные -->
    <SC_Section v-if="builtIn || filteredRemote.length || loadMoreFailed">
      <SC_SectionTitle>{{ t('miniapps.sectionPopular') }}</SC_SectionTitle>
      <SC_Grid>
        <CardItem
          v-if="builtIn"
          built-in
          :id="builtIn.id"
          :name="builtIn.name"
          :description="builtIn.description"
          :icon="builtIn.icon ?? ''"
          @open="openInstalled(builtIn.id)"
        />
        <CardItem
          v-for="entry in filteredRemote"
          :key="'r:' + entry.id"
          :id="entry.id"
          :name="entry.name"
          :description="entry.description"
          :icon="entry.icon ?? ''"
          :is-fav="favStore.isFavorite(entry.id)"
          @open="openRemote(entry)"
          @toggle-favorite="toggleFavRemote(entry)"
        />
      </SC_Grid>

      <!-- Подгрузка при прокрутке. Метка заново после каждой страницы: иначе
           видимая метка второй раз не сработает. -->
      <SC_LoadMoreSentinel
        v-if="hasMore && !loadMoreFailed && !isLoading"
        ref="loadMoreSentinel"
        data-testid="miniapps-load-more-sentinel"
        aria-hidden="true"
      />
      <SC_LoadMore v-if="loadMoreFailed">
        <SC_LoadMoreBtn type="button" :disabled="isLoading" @click="loadMore">
          {{ isLoading ? t('miniapps.loading') : t('miniapps.loadMore') }}
        </SC_LoadMoreBtn>
      </SC_LoadMore>
      <SC_LoadMoreStatus v-else-if="isLoadingMore" role="status">
        {{ t('miniapps.loading') }}
      </SC_LoadMoreStatus>
    </SC_Section>
    <SC_Empty v-else-if="isLoading">{{ t('miniapps.loading') }}</SC_Empty>

    <!-- Загруженные самим пользователем (S51) -->
    <SC_Section v-if="filteredLocal.length > 0">
      <SC_SectionTitle>{{ t('miniapps.sectionLocal') }}</SC_SectionTitle>
      <SC_Grid>
        <CardItem
          v-for="app in filteredLocal"
          :key="'l:' + app.manifest.id"
          :id="app.manifest.id"
          :name="app.manifest.name"
          :description="localDescription(app)"
          :icon="app.icon"
          :is-fav="favStore.isFavorite(app.manifest.id)"
          :can-delete="true"
          @open="openInstalled(app.manifest.id)"
          @toggle-favorite="toggleFavInstalled(app)"
          @remove="askRemove(app)"
        />
      </SC_Grid>
    </SC_Section>

    <SC_Empty v-if="nothingShown">
      {{ search || activeCategory ? t('miniapps.nothingFound') : t('miniapps.catalogEmpty') }}
    </SC_Empty>

    <SC_Footer>
      <SC_FooterLink v-if="shelfStore.hidden" type="button" @click="shelfStore.setHidden(false)">
        {{ t('miniapps.shelfShowAgain') }}
      </SC_FooterLink>
      <SC_FooterLink type="button" @click="sideloadOpen = true">
        {{ t('miniapps.sideloadButton') }}
      </SC_FooterLink>
    </SC_Footer>

    <SideloadModal :open="sideloadOpen" @close="sideloadOpen = false" />
  </div>
</template>

<script setup lang="ts">
import CardItem from './mini-apps-grid-card.vue'
import SideloadModal from './sideload-modal.vue'
import InputSearch from '@/components/input-search/input-search.vue'
import {
  SC_Search,
  SC_Categories,
  SC_CategoryChip,
  SC_Section,
  SC_SectionTitle,
  SC_Grid,
  SC_LoadMore,
  SC_LoadMoreBtn,
  SC_LoadMoreStatus,
  SC_LoadMoreSentinel,
  SC_Empty,
  SC_Error,
  SC_Footer,
  SC_FooterLink,
} from './mini-apps-grid.styled'
import { useMiniAppsGrid } from '@/features/mini-apps/use-mini-apps-grid'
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
