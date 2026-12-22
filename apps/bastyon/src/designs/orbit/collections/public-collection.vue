<script setup lang="ts">
import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Globe, Play, Shuffle, Send, Lock, Share2, SquarePen, Trash2 } from '@lucide/vue'
import type { DialogOptions } from '@/services/dialog-types'
import { usePublicCollection } from '@/features/media/collections/use-public-collection'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import OrbitButton from '../controls/orbit-button.vue'
import AccountSummary from '../controls/account-summary.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import Confirmation from '../actions/confirmation.vue'
import MediaResults from '../catalog/media-results.vue'
import DownloadAll from '../catalog/download-all.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import { SC_Box } from './styled'
import { kindIcons } from './icons'
defineEmits<{ filter: []; login: [] }>()
const { t } = useI18n()
const { imageBlocked } = useTorMedia()
const question = shallowRef<DialogOptions>()
const {
  load,
  loading,
  collection,
  failed,
  kind,
  coverSrc,
  onCoverError,
  stateLabel,
  authorPath,
  authorName,
  authorAvatar,
  meta,
  mediaItems,
  play,
  livePosts,
  share,
  canShareToChat,
  sendToChat,
  isOwn,
  edit,
  toPrivate,
  confirmDelete,
  dismissFailed,
  removedCount,
  dropRemoved,
  info,
  source,
} = usePublicCollection((options) => (question.value = options))
</script>
<template>
  <SC_Stream>
    <OrbitSkeleton v-if="loading && !collection" :rows="4" />
    <SC_Notice v-else-if="!collection" role="alert"
      >{{ t(failed ? 'collections.loadFailed' : 'collections.notFound') }}
      <OrbitButton v-if="failed" @click="load">{{ t('shelf.retry') }}</OrbitButton>
      <router-link to="/collections">{{ t('shelf.title') }}</router-link></SC_Notice
    >
    <template v-else>
      <SC_Box>
        <router-link to="/collections"><ArrowLeft :size="16" /> {{ t('shelf.title') }}</router-link>
        <div class="hero">
          <div class="cover" :class="{ square: kind === 'audio' }">
            <img
              v-if="!imageBlocked && safeHttpImageUrl(coverSrc)"
              :src="safeHttpImageUrl(coverSrc)!"
              alt=""
              referrerpolicy="no-referrer"
              @error="onCoverError"
            />
            <component :is="kindIcons[kind]" :size="44" v-else />
          </div>
          <div class="details">
            <small
              ><Globe :size="15" /> {{ t('lists.visibility.public') }} /
              {{ t('collections.kinds.' + kind) }} / {{ meta }}</small
            >
            <h2>{{ collection.caption || t('media.untitled') }}</h2>
            <strong v-if="stateLabel" role="status">{{ stateLabel }}</strong>
            <router-link :to="authorPath"
              ><AccountSummary :title="authorName" :image="authorAvatar"
            /></router-link>
          </div>
        </div>
        <p v-if="collection.description">{{ collection.description }}</p>
        <div class="line">
          <OrbitButton v-if="mediaItems.length" data-testid="play-all" @click="play(false)"
            ><Play :size="18" />{{ t('media.playAll') }}</OrbitButton
          >
          <OrbitButton
            v-if="mediaItems.length > 1"
            class="aux"
            :title="t('media.shuffle')"
            :aria-label="t('media.shuffle')"
            variant="soft"
            @click="play(true)"
            ><Shuffle :size="18" />{{ t('media.shuffle') }}</OrbitButton
          >
          <DownloadAll @login="$emit('login')" v-if="kind !== 'posts'" :posts="livePosts" />
          <OrbitButton
            class="aux"
            :title="t('collections.share')"
            :aria-label="t('collections.share')"
            variant="soft"
            @click="share"
            ><Share2 :size="18" />{{ t('collections.share') }}</OrbitButton
          >
          <OrbitButton
            v-if="canShareToChat && !collection.pending"
            data-testid="collection-share-to-chat"
            variant="ghost"
            :title="t('shareToChat.action')"
            :icon-label="t('shareToChat.action')"
            @click="sendToChat"
            ><Send :size="18"
          /></OrbitButton>
          <template v-if="isOwn && !collection.pending">
            <OrbitButton variant="ghost" @click="edit"
              ><SquarePen :size="18" />{{ t('collections.edit') }}</OrbitButton
            >
            <OrbitButton
              class="aux"
              :title="t('lists.makePrivate')"
              :aria-label="t('lists.makePrivate')"
              variant="ghost"
              data-testid="collection-make-private"
              @click="toPrivate"
              ><Lock :size="18" />{{ t('lists.makePrivate') }}</OrbitButton
            >
            <OrbitButton
              variant="ghost"
              :title="t('collections.delete')"
              :icon-label="t('collections.delete')"
              @click="confirmDelete"
              ><Trash2 :size="18"
            /></OrbitButton>
          </template>
          <OrbitButton v-if="isOwn && collection.failed" variant="soft" @click="dismissFailed">{{
            t('collections.dismissFailed')
          }}</OrbitButton>
        </div>
      </SC_Box>
      <SC_Notice v-if="removedCount"
        >{{ t('collections.removedItems', { n: removedCount }, removedCount) }}
        <OrbitButton v-if="isOwn && !collection.pending" variant="soft" @click="dropRemoved">{{
          t('collections.dropRemoved')
        }}</OrbitButton></SC_Notice
      >
      <MediaResults
        :kind="kind"
        :posts="livePosts"
        :info="info"
        :source="source"
        :loading="loading"
        :empty-text="t('collections.empty')"
        numbered
        @filter="$emit('filter')"
        @login="$emit('login')"
      />
    </template>
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
  </SC_Stream>
</template>
