<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Lock, Play, Shuffle } from '@lucide/vue'
import type { LibraryKind } from '@/services/media-library/media-library-doc'
import { useLibraryView } from '@/features/media/use-library-view'
import OrbitButton from '../controls/orbit-button.vue'
import MediaResults from '../catalog/media-results.vue'
import DownloadAll from '../catalog/download-all.vue'
import { SC_Stream } from '../feed/styled'
import { SC_Box } from './styled'
const props = defineProps<{ kind: LibraryKind; listId: string }>()
defineEmits<{ filter: []; login: [] }>()
const { t } = useI18n()
const {
  ids,
  posts,
  info,
  loading,
  error,
  hasMore,
  filtered,
  loadMore,
  retry,
  all,
  source,
  emptyText,
  queueItems,
  preparing,
  playAllFrom,
} = useLibraryView(props)
</script>
<template>
  <SC_Stream data-testid="library-list">
    <SC_Box>
      <div class="line" v-if="posts.length">
        <template v-if="queueItems.length">
          <OrbitButton :busy="preparing" @click="playAllFrom(false)" data-testid="play-all"
            ><Play :size="18" />{{ t('media.playAll') }}</OrbitButton
          >
          <OrbitButton variant="soft" :disabled="preparing" @click="playAllFrom(true)"
            ><Shuffle :size="18" />{{ t('media.shuffle') }}</OrbitButton
          >
        </template>
        <DownloadAll
          @login="$emit('login')"
          v-if="kind !== 'posts'"
          :posts="posts"
          :resolve="all"
          :complete="!hasMore"
        />
        <small v-if="!filtered">{{ t('library.count', { n: ids.length }, ids.length) }}</small>
      </div>
      <small><Lock :size="14" /> {{ t('library.privateNote') }}</small>
    </SC_Box>
    <MediaResults
      :kind="kind"
      :posts="posts"
      :info="info"
      :source="source"
      :loading="loading"
      :error="error"
      :has-more="hasMore"
      :empty-text="emptyText"
      @more="loadMore"
      @retry="retry"
      @login="$emit('login')"
      @filter="$emit('filter')"
    />
  </SC_Stream>
</template>
