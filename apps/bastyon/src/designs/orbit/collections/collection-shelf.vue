<script setup lang="ts">
import UiSelect from '@/ui/select'
import TopicLink from '../help/topic-link.vue'
import { shallowRef } from 'vue'
import { useViewport } from '@/composables/use-viewport'
import { useI18n } from 'vue-i18n'
import { Bookmark, Clock, Download, Globe, Lock, Plus, Search, Library } from '@lucide/vue'
import { useCollectionShelf } from '@/features/media/collections/use-collection-shelf'
import type { DialogOptions } from '@/services/dialog-types'
import Confirmation from '../actions/confirmation.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import { SC_Box, SC_Builtins, SC_Shelf } from './styled'
import ShelfCard from './shelf-card.vue'
const props = defineProps<{ section?: 'video' | 'audio' }>()
const { t } = useI18n()
const { isMobile } = useViewport()
const icons = { favorites: Bookmark, later: Clock, downloads: Download }
const question = shallowRef<DialogOptions>()
const {
  builtins,
  create,
  KIND_FILTERS,
  VISIBILITY_FILTERS,
  kindFilter,
  visibilityFilter,
  kindTotals,
  visibilityTotals,
  search,
  shown,
  labelOf,
  onAction,
  filtering,
  publicReady,
  publicStatus,
  reload,
  renaming,
  nameDraft,
  saveName,
} = useCollectionShelf((options) => (question.value = options), props.section)
</script>
<template>
  <SC_Stream :data-testid="section ? 'playlists-tab' : 'my-collections'">
    <SC_Builtins v-if="!section" :aria-label="t('shelf.builtins')">
      <router-link
        v-for="item in builtins"
        :key="item.id"
        :to="item.to"
        :data-testid="'shelf-builtin-' + item.id"
      >
        <component :is="icons[item.id]" :size="20" />
        <b>{{ item.label }}</b
        ><span>{{ item.count }}</span>
        <small>{{
          t(item.id === 'downloads' ? 'shelf.onDevice' : 'lists.visibility.private')
        }}</small>
      </router-link>
    </SC_Builtins>
    <SC_Box>
      <div class="line tools">
        <router-link v-if="section" to="/collections" data-testid="shelf-link"
          ><Library :size="18" /> {{ t('shelf.manage') }}</router-link
        >
        <h2 v-else class="mine">{{ t('shelf.mine') }}</h2>
        <details class="help">
          <summary>{{ t('sidebarData.tabs.help') }}</summary>
          <small
            >{{ t(section ? 'collections.publicNote' : 'shelf.lead') }}
            <TopicLink topic="collections">{{ t('sidebarData.tabs.help') }}</TopicLink></small
          >
        </details>
        <OrbitButton
          class="end"
          :data-testid="section ? 'playlists-create' : 'shelf-create'"
          @click="create"
          ><Plus :size="18" />{{
            t(section ? 'collections.newPlaylist' : 'shelf.create')
          }}</OrbitButton
        >
      </div>
      <OrbitField
        v-model="search"
        hide-label
        :label="t('shelf.search')"
        type="search"
        :placeholder="t('shelf.search')"
        ><template #prefix><Search :size="18" /></template
      ></OrbitField>
      <div v-if="isMobile" class="compact">
        <UiSelect
          v-if="!section"
          v-model:value="kindFilter"
          :aria-label="t('lists.whatInside')"
          :dropdown-match-select-width="false"
          :options="
            KIND_FILTERS.map((value) => ({
              value,
              label: t('shelf.kindFilters.' + value) + ' (' + kindTotals[value] + ')',
            }))
          "
        />
        <UiSelect
          v-model:value="visibilityFilter"
          :aria-label="t('lists.whoSees')"
          :dropdown-match-select-width="false"
          :options="
            VISIBILITY_FILTERS.map((value) => ({
              value,
              label: t('shelf.visibilityFilters.' + value) + ' (' + visibilityTotals[value] + ')',
            }))
          "
        />
      </div>
      <div v-else class="line groups">
        <div v-if="!section" class="line filters" role="group" :aria-label="t('lists.whatInside')">
          <button
            v-for="option in KIND_FILTERS"
            :key="option"
            type="button"
            :aria-pressed="kindFilter === option"
            :data-testid="'shelf-filter-' + option"
            @click="kindFilter = option"
          >
            {{ t('shelf.kindFilters.' + option) }} <span>{{ kindTotals[option] }}</span>
          </button>
        </div>
        <div class="line filters" role="group" :aria-label="t('lists.whoSees')">
          <button
            v-for="option in VISIBILITY_FILTERS"
            :key="option"
            type="button"
            :aria-pressed="visibilityFilter === option"
            :data-testid="'shelf-visibility-' + option"
            @click="visibilityFilter = option"
          >
            <Globe v-if="option === 'public'" :size="15" /><Lock
              v-if="option === 'private'"
              :size="15"
            />{{ t('shelf.visibilityFilters.' + option) }}
            <span>{{ visibilityTotals[option] }}</span>
          </button>
        </div>
      </div></SC_Box
    >
    <SC_Notice v-if="publicStatus === 'error'" role="alert"
      >{{ t('shelf.loadFailed')
      }}<OrbitButton @click="reload">{{ t('shelf.retry') }}</OrbitButton></SC_Notice
    >
    <SC_Shelf v-if="shown.length" data-testid="shelf-list">
      <ShelfCard
        manageable
        v-for="row in shown"
        :key="row.key"
        :row="row"
        :label="labelOf(row)"
        @action="onAction(row, $event)"
      />
    </SC_Shelf>
    <OrbitSkeleton v-else-if="!publicReady" :rows="3" />
    <SC_Notice v-else-if="publicStatus !== 'error'" data-testid="shelf-empty">{{
      section && !search.trim() && visibilityFilter === 'all'
        ? t('collections.noneYet.' + section)
        : t(filtering ? 'shelf.nothingFound' : 'shelf.none')
    }}</SC_Notice>
    <small v-if="!publicReady && shown.length" role="status">{{ t('shelf.publicLoading') }}</small>
    <OrbitDialog
      v-if="renaming"
      :open="true"
      :title="t('shelf.renameTitle')"
      @update:open="renaming = null"
    >
      <OrbitField
        v-model="nameDraft"
        :label="t('library.newPlaylistName')"
        maxlength="100"
        data-testid="shelf-name"
        @keydown.enter.prevent="saveName"
      />
      <template #actions>
        <OrbitButton variant="ghost" @click="renaming = null">{{
          t('library.cancel')
        }}</OrbitButton>
        <OrbitButton :disabled="!nameDraft.trim()" @click="saveName">{{
          t('library.save')
        }}</OrbitButton>
      </template>
    </OrbitDialog>
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
  </SC_Stream>
</template>
