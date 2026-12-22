<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { Play, Plus, Search, X } from '@lucide/vue'
import { useAuthorMedia, type AuthorMediaProps } from '@/features/profile/use-author-media'
import { AUTHOR_ORDERS } from '@/features/profile/use-profile-video-filters'
import { publicRows } from '@/features/media/collections/collection-shelf'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import ShelfCard from '../collections/shelf-card.vue'
import { SC_Shelf } from '../collections/styled'
import { SC_Stream, SC_Notice } from '../feed/styled'
import MediaResults from '../catalog/media-results.vue'
import { SC_Toolbar } from '../catalog/styled'
import { SC_MediaHead, SC_MediaTools } from './media.styled'

const props = defineProps<AuthorMediaProps>()
defineEmits<{ filter: []; login: [] }>()
const { t } = useI18n()
const {
  isOwn,
  list,
  status,
  create,
  reloadCollections,
  filters,
  draft,
  submitSearch,
  tagOptions,
  videoEmptyText,
  feed,
  posts,
  source,
} = useAuthorMedia(props)
const { query, order, tag, setOrder, setTag } = filters
const { info, loading, error, hasMore, loadMore, capped } = feed
const rows = computed(() => publicRows(list.value))
const expanded = ref(false)
const previewCount = 3
const canExpand = computed(() => props.kind !== 'posts' && rows.value.length > previewCount)
const visible = computed(() =>
  canExpand.value && !expanded.value ? rows.value.slice(0, previewCount) : rows.value
)
const results = useTemplateRef<InstanceType<typeof MediaResults>>('results')
</script>
<template>
  <SC_Stream data-testid="profile-media-tab">
    <SC_MediaHead v-if="isOwn || rows.length || kind === 'posts'">
      <h2>{{ t('collections.profileTitle.' + kind) }}</h2>
      <template v-if="isOwn">
        <router-link to="/collections" data-testid="shelf-link">{{
          t('shelf.manage')
        }}</router-link>
        <OrbitButton v-if="kind !== 'posts'" variant="soft" @click="create">
          <Plus :size="17" />{{ t('collections.newPlaylist') }}
        </OrbitButton>
      </template>
    </SC_MediaHead>
    <SC_Shelf v-if="rows.length" :class="{ compact: kind !== 'posts' }">
      <ShelfCard
        v-for="row in visible"
        :key="row.key"
        :row="row"
        :label="row.name || t('media.untitled')"
      />
    </SC_Shelf>
    <OrbitButton
      v-if="canExpand"
      variant="ghost"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ t(expanded ? 'comments.collapse' : 'comments.showAll') }} ({{ rows.length }})
    </OrbitButton>
    <SC_Notice v-if="status === 'error'" role="alert">
      {{ t('shelf.loadFailed')
      }}<OrbitButton @click="reloadCollections">{{ t('shelf.retry') }}</OrbitButton>
    </SC_Notice>
    <OrbitSkeleton v-else-if="!rows.length && status === 'loading'" :rows="1" />
    <SC_Notice v-else-if="!rows.length && (isOwn || kind === 'posts')" role="status">
      {{ t(isOwn ? 'collections.noneYet.' + kind : 'collections.profileEmpty') }}
    </SC_Notice>

    <template v-if="kind !== 'posts'">
      <SC_MediaHead>
        <h2>{{ t('collections.profileMedia.' + kind) }}</h2>
        <OrbitButton v-if="posts.length" data-testid="play-all" @click="results?.startList()">
          <Play :size="17" />{{ t('media.playAll') }}
        </OrbitButton>
      </SC_MediaHead>
      <SC_Toolbar v-if="kind === 'video'" data-testid="profile-video-tools">
        <SC_MediaTools>
          <form role="search" @submit.prevent="submitSearch">
            <OrbitField
              v-model="draft"
              :label="t('profile.videos.searchPlaceholder')"
              hide-label
              :placeholder="t('profile.videos.searchPlaceholder')"
              maxlength="200"
              enterkeyhint="search"
              data-testid="profile-video-search"
              @keydown.esc="draft = ''"
            >
              <template #suffix>
                <OrbitButton
                  v-if="draft"
                  variant="ghost"
                  :icon-label="t('a11y.clear')"
                  @click="draft = ''"
                  ><X :size="17"
                /></OrbitButton>
                <OrbitButton type="submit" variant="soft" :icon-label="t('a11y.search')"
                  ><Search :size="18"
                /></OrbitButton>
              </template>
            </OrbitField>
          </form>
          <div v-if="query" class="result" role="status">
            {{ t('profile.videos.results', { q: query }) }}
          </div>
          <div v-else class="choices" role="group" :aria-label="t('profile.videos.orderLabel')">
            <button
              v-for="option in AUTHOR_ORDERS"
              :key="option"
              type="button"
              :aria-pressed="order === option"
              :data-testid="'profile-video-order-' + option"
              @click="setOrder(option)"
            >
              {{ t('profile.videos.order.' + option) }}
            </button>
            <select
              v-if="tagOptions.length > 2 || tag"
              :value="tag"
              :aria-label="t('profile.videos.tagLabel')"
              data-testid="profile-video-tag"
              @change="setTag(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="item in tagOptions" :key="item.value" :value="item.value">
                {{ item.label }}
              </option>
            </select>
          </div>
        </SC_MediaTools>
      </SC_Toolbar>
      <MediaResults
        ref="results"
        :kind="kind"
        :posts="posts"
        :info="info"
        :source="source"
        :loading="loading"
        :error="error"
        :has-more="hasMore"
        :empty-text="kind === 'video' ? videoEmptyText : t('collections.noMedia.audio')"
        @more="loadMore()"
        @retry="loadMore()"
        @filter="$emit('filter')"
        @login="$emit('login')"
      />
      <SC_Notice v-if="capped" data-testid="profile-video-capped" role="status">
        {{ t('profile.videos.capped.' + order) }}
      </SC_Notice>
    </template>
  </SC_Stream>
</template>
