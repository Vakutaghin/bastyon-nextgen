<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ChevronUp } from '@lucide/vue'
import { usePostMedia, visiblePreviews } from '@/features/posts/card/use-post-media'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import type { AdaptedPost } from '@/types/adapted-post'
import { canEmbedYoutube } from '@/helpers/common/video-embed-url'
import { useTorMedia } from '@/composables/use-tor-media'
import OrbitButton from '../controls/orbit-button.vue'
import LinkCard from './link-card.vue'
import { SC_Links } from './links.styled'
const props = defineProps<{ post: AdaptedPost }>()
const { t } = useI18n()
const { mediaBlocked } = useTorMedia()
const { previewItems } = usePostMedia(() => props.post)
const prefs = useAppPreferencesStore()
const youtube = canEmbedYoutube(window.location.protocol)
const items = computed(() => visiblePreviews(previewItems.value, prefs, mediaBlocked.value))
const expanded = ref(false)
</script>
<template>
  <SC_Links v-if="items.length">
    <template v-for="(item, i) in expanded ? items : items.slice(0, 1)" :key="item.url">
      <LinkCard v-if="!item.embed" :url="item.url" :first="i === 0" :fallback="item.fallback" />
      <small v-else-if="mediaBlocked">{{ t('torMedia.embedBlocked') }}</small>
      <a
        v-else-if="item.embed.kind === 'youtube' && !youtube"
        :href="item.url"
        target="_blank"
        rel="noopener noreferrer"
        >{{ t('postCard.watchOnYoutube') }}</a
      >
      <iframe
        v-else
        :src="item.embed.embedUrl"
        :title="item.embed.kind === 'youtube' ? 'YouTube' : 'Vimeo'"
        loading="lazy"
        allow="encrypted-media; picture-in-picture; fullscreen"
        referrerpolicy="strict-origin-when-cross-origin"
        allowfullscreen
      />
      <OrbitButton
        v-if="i === 0 && items.length > 1"
        variant="soft"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <ChevronUp v-if="expanded" :size="16" /><ChevronDown v-else :size="16" />
        {{
          expanded ? t('common.collapseLinks') : t('common.moreLinks', { count: items.length - 1 })
        }}
      </OrbitButton>
    </template>
  </SC_Links>
</template>
