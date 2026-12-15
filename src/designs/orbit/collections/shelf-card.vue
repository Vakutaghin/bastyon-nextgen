<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Ellipsis, Globe, Lock } from '@lucide/vue'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { useEditsLeft } from '@/features/posts/card/use-edits-left'
import { COLLECTION_EDIT_LIMIT } from '@/services/collections/collection-model'
import type { ShelfRow, ShelfAction } from '@/features/media/collections/collection-shelf'
import OrbitMenu from '../overlays/orbit-menu.vue'
import type { MenuItem } from '../overlays/use-menu'
import { kindIcons } from './icons'
const props = defineProps<{ row: ShelfRow; label: string; manageable?: boolean }>()
defineEmits<{ action: [id: ShelfAction] }>()
const { t } = useI18n()
const { mediaBlocked } = useTorMedia()
const failed = ref(0)
watch(
  () => [props.row.cover, props.row.fallbackCover],
  () => (failed.value = 0)
)
const cover = computed(() => {
  const { cover, fallbackCover } = props.row
  if (mediaBlocked.value || failed.value > 1) return null
  return failed.value === 0
    ? safeHttpImageUrl(cover)
    : fallbackCover !== cover
      ? safeHttpImageUrl(fallbackCover)
      : null
})
const status = computed(() => {
  const c = props.row.collection
  if (c?.failed) return t('collections.notInBlock')
  if (c?.pending === 'delete') return t('collections.deleting')
  return c?.pending || c?.queued || props.row.replacing ? t('collections.publishing') : ''
})
const { editsLeft, refresh } = useEditsLeft(
  computed(() => (props.row.collection ? [props.row.collection] : []))
)
const items = computed<MenuItem[]>(() => {
  const c = props.row.collection
  if (props.row.replacing) return []
  if (!c)
    return [
      { id: 'rename', label: t('library.rename') },
      { id: 'make-public', label: t('lists.makePublic') },
      { id: 'delete', label: t('library.delete') },
    ]
  if (c.failed) return [{ id: 'dismiss', label: t('collections.dismissFailed') }]
  const share = { id: 'share', label: t('collections.share') }
  if (c.pending) return [share]
  const n = editsLeft.value[c.txid]
  return [
    { id: 'edit', label: t('collections.edit') },
    ...(n === undefined
      ? []
      : [
          {
            id: 'left',
            label: t('collections.editsLeft', { n, max: COLLECTION_EDIT_LIMIT }),
            disabled: true,
          },
        ]),
    share,
    { id: 'chat', label: t('shareToChat.action') },
    { id: 'make-private', label: t('lists.makePrivate') },
    { id: 'delete', label: t('collections.delete') },
  ]
})
</script>
<template>
  <article data-testid="shelf-row" :data-key="row.key" :data-visibility="row.visibility">
    <router-link :to="row.to" :data-testid="row.collection ? 'collection-card' : undefined">
      <div class="art">
        <img
          v-if="cover"
          :src="cover"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
          @error="failed++"
        />
        <component v-else :is="kindIcons[row.kind]" :size="36" />
        <small
          ><component :is="row.collection ? Globe : Lock" :size="14" />{{
            t('lists.visibility.' + row.visibility)
          }}</small
        >
      </div>
      <b :title="label">{{ label }}</b>
      <span>{{ t('collections.kindCount.' + row.kind, { n: row.count }, row.count) }}</span>
      <strong v-if="status">{{ status }}</strong>
    </router-link>
    <div class="menu" v-if="manageable && items.length" data-testid="shelf-row-menu">
      <OrbitMenu
        compact
        :items="items"
        :label="t('shelf.more') + ' - ' + label"
        @select="$emit('action', $event as ShelfAction)"
        @visibility="$event && row.collection && !row.collection.pending && refresh()"
        ><Ellipsis :size="20"
      /></OrbitMenu>
    </div>
  </article>
</template>
