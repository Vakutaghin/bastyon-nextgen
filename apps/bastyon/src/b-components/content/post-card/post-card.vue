<template>
  <SC_PostCard v-if="deleted" class="post-card" role="article">
    <SC_RepostDeleted>
      <DeleteOutlined class="repost-deleted-icon" />
      <span>{{ t('postCard.deleted') }}</span>
    </SC_RepostDeleted>
  </SC_PostCard>
  <SC_PostCard v-else ref="postCardRef" class="post-card" role="article">
    <SC_BoostedBadge v-if="boosted">
      <RiseOutlined />
      {{ t('postCard.boosted') }}
    </SC_BoostedBadge>
    <SC_PinnedBadge v-if="pinned" data-testid="post-pinned">
      <PushpinOutlined />
      {{ t('postCard.pinned') }}
    </SC_PinnedBadge>
    <!-- Свой пост, не попавший в блок за час: текст здесь, чтобы его не потерять. -->
    <SC_TxFailedNote v-if="post.txFailed" data-testid="post-tx-failed">
      <SC_PendingBadge class="failed">
        <ExclamationCircleOutlined />
        {{ t('postMsg.txFailed') }}
      </SC_PendingBadge>
      <span>{{ t('postMsg.txFailedHint') }}</span>
      <SC_TxFailedDismiss type="button" @click="dismissFailed">
        {{ t('postMsg.txFailedDismiss') }}
      </SC_TxFailedDismiss>
    </SC_TxFailedNote>
    <SC_PendingBadge v-else-if="post.pending" :title="pendingLabel" data-testid="post-tx-pending">
      <ClockCircleOutlined />
      {{ pendingLabel }}
    </SC_PendingBadge>
    <SC_VisibilityBadge v-if="visibilityLabel && !restriction">
      <LockOutlined />
      {{ visibilityLabel }}
    </SC_VisibilityBadge>
    <PostCardHeader
      :post="post"
      :author-override="authorOverride"
      :post-href="postHref"
      @open-post="openPost"
    />

    <component :is="isRepost ? SC_RepostInnerCard : 'div'">
      <SC_RepostDeleted v-if="isRepost && post.repostDeleted">
        <DeleteOutlined class="repost-deleted-icon" />
        <span>{{ t('postCard.repostDeleted') }}</span>
      </SC_RepostDeleted>

      <!-- Пост для платных подписчиков: как открыть — оформить, подписаться, войти. -->
      <PaidPostNotice v-else-if="restriction === 'paid'" :author="restrictedAuthor" />

      <!-- Пост не для этого читателя: текст в сети открыт, прячет его приложение. -->
      <SC_RestrictedNotice v-else-if="restriction" role="note">
        <LockOutlined />
        <span>{{ t(`postCard.restricted.${restriction}`) }}</span>
      </SC_RestrictedNotice>

      <template v-else>
        <SC_RepostOriginalAuthor v-if="isRepost && post.repostAuthor">
          <router-link
            :to="'/' + (post.repostAuthor.name || post.repostAuthor.address)"
            class="author-link"
          >
            <Avatar
              :src="userAvatar(post.repostAuthor.address, post.repostAuthor.avatar) ?? undefined"
              :alt="repostAuthorName"
              :fallback-text="repostAuthorName"
              :size="50"
              :mark="userMarkOf(post.repostAuthor.address)"
            />
          </router-link>
          <SC_RepostOriginalAuthorInfo>
            <SC_RepostOriginalAuthorName>
              <router-link :to="'/' + (post.repostAuthor.name || post.repostAuthor.address)">
                {{ repostAuthorName }}
              </router-link>
            </SC_RepostOriginalAuthorName>
            <SC_RepostOriginalAuthorTime v-if="originalAuthorFormattedTime">
              {{ originalAuthorFormattedTime }}
            </SC_RepostOriginalAuthorTime>
          </SC_RepostOriginalAuthorInfo>
        </SC_RepostOriginalAuthor>

        <!-- На телефоне картинки и ролик — во всю ширину карточки (--post-bleed). -->
        <ArticleHeading
          v-if="cover && decodedTitle"
          class="post-cover"
          :image="cover"
          :title="decodedTitle"
        >
          <h2 dir="auto">
            <a v-if="opensArticle" :href="postHref" @click.prevent="openPost">{{ decodedTitle }}</a>
            <template v-else>{{ decodedTitle }}</template>
          </h2>
        </ArticleHeading>
        <SC_PostMedia
          v-else-if="hasMedia && (!audios.length || post.images?.length)"
          data-testid="post-media"
        >
          <PostCardImages
            v-if="post.images && post.images.length > 0"
            :images="post.images"
            :opens-post="opensArticle"
            @open-post="openPost"
          />

          <VideoPlayer
            v-else-if="(post.type === 'video' || post.type === 'audio') && post.videoUrl"
            :ref="setPlayer"
            :video-url="post.videoUrl"
            :autoplay="autoplayVideo || prefs.videoAutoplay"
            :is-audio="post.type === 'audio'"
            :audio-id="post.type === 'audio' ? postId : ''"
            :chapters="chapters"
            :title="decodedTitle || post.author?.name || 'Bastyon'"
            :artist="post.author?.name || ''"
            :pause-offscreen="inFeed"
            @ended="emit('media-ended')"
          />

          <PostCardVideoPlaceholder v-else />
        </SC_PostMedia>

        <VideoDetails
          class="post-video-details"
          v-if="hasVideoDetails"
          :views="viewsLabel"
          :compact="!showFull && !inModal && viewsCount ? formatCompact(viewsCount) : undefined"
          :qualities="downloadQualities"
          :post="canDownload ? post : undefined"
        />
        <SC_PostTitle
          v-if="decodedTitle && !cover"
          :class="{ 'opens-post': opensArticle }"
          @click="opensArticle && openPost()"
        >
          {{ decodedTitle }}
        </SC_PostTitle>

        <!-- Аудиокнига, альбом: записей в посте несколько. -->
        <PostAudios
          v-if="audios.length"
          :key="postId"
          :post="post as AdaptedPost"
          :audios="audios"
          :title="decodedTitle || post.author?.name || 'Bastyon'"
          :expanded="showFull"
          :autoplay="autoplayVideo"
        />

        <PostCardContent
          :post="post"
          :max-length="maxLength"
          :max-blocks="maxBlocks"
          :show-full="showFull"
          :is-collapsed="isCollapsed"
          :chapters="chapters"
          @seek-timecode="handleSeekTimecode"
        />

        <PostCardPoll
          v-if="poll && postId"
          :post-id="postId"
          :poll="poll"
          :post-pending="post.pending"
        />

        <LinkPreviewList :key="postId" :items="visiblePreviewItems" v-slot="{ item, first }">
          <LinkPreviewCard
            v-if="!item.embed"
            :url="item.url"
            :lazy="first"
            :fallback="item.fallback"
          />
          <TorBlockedNotice v-else-if="mediaBlocked" :message="t('torMedia.embedBlocked')" />
          <SC_PostCardYoutube v-else>
            <SC_VideoEmbedLink
              v-if="item.embed.kind === 'youtube' && !youtubeEmbeddable"
              :href="item.embed.watchUrl"
              @click.prevent="openExternal(item.embed.watchUrl)"
            >
              <img
                :src="`https://i.ytimg.com/vi/${item.embed.id}/hqdefault.jpg`"
                alt=""
                loading="lazy"
              />
              <SC_VideoEmbedLinkLabel>
                <PlayCircleOutlined />
                {{ t('postCard.watchOnYoutube') }}
              </SC_VideoEmbedLinkLabel>
            </SC_VideoEmbedLink>
            <iframe
              v-else
              :src="
                autoplayVideo && first ? autoplayEmbedUrl(item.embed.embedUrl) : item.embed.embedUrl
              "
              :title="item.embed.kind === 'vimeo' ? 'Vimeo video player' : 'YouTube video player'"
              frameborder="0"
              allow="
                accelerometer;
                autoplay;
                clipboard-write;
                encrypted-media;
                gyroscope;
                picture-in-picture;
                web-share;
              "
              referrerpolicy="strict-origin-when-cross-origin"
              allowfullscreen
            />
          </SC_PostCardYoutube>
        </LinkPreviewList>

        <PostCardCategoriesTags :post="post" />

        <SC_PostActions v-if="!post.pending" class="post-actions">
          <StarRating
            v-if="post.hash || post.txid || post.id"
            :rating="averageRating"
            :user-vote="post.myVal"
            :voters-count="post.scoreCnt || 0"
            :score-sum="post.scoreSum || 0"
            :share-id="postId"
            :content-author-address="post.author?.address || ''"
            @error="handleRatingError"
          />

          <SC_PostActionBtn
            v-if="canRepost"
            type="button"
            :aria-label="t('postCard.repostAction')"
            @click="openRepost"
          >
            <RetweetOutlined />
            <span>{{ t('postCard.repostAction') }}</span>
          </SC_PostActionBtn>

          <SC_PostActionBtn
            v-if="canAddToList"
            type="button"
            :aria-label="addToListLabel"
            data-testid="post-add-to-list"
            @click="openAddToList"
          >
            <AddToListIcon />
            <span>{{ addToListLabel }}</span>
          </SC_PostActionBtn>

          <Dropdown v-model:open="shareMenuOpen" :trigger="['click']" placement="bottomRight">
            <SC_PostActionBtn type="button" :aria-label="t('postCard.shareAction')">
              <ShareAltOutlined />
              <span>{{ t('postCard.shareAction') }}</span>
            </SC_PostActionBtn>
            <template #overlay>
              <PostShareMenu
                :url="postUrl"
                :chat-link="chatLink"
                :embed-code="embedCode"
                :text="shareText"
                :can-report="canReport"
                :can-block="canBlockAuthor"
                :is-blocked="isAuthorBlocked"
                :can-chain-info="isTxid(post.txid)"
                :can-pin="canPin"
                :is-pinned="isPinned"
                @report="onReportPost"
                @block="onBlockAuthor"
                @chain-info="openChainInfo"
                @pin="togglePin"
                @done="shareMenuOpen = false"
              />
            </template>
          </Dropdown>

          <!-- Скачать для просмотра без сети, как у YouTube. -->
          <OfflineDownloadButton v-if="canDownload" :post="post" />

          <SC_PostActionBtn
            v-if="canBoost"
            type="button"
            :aria-label="t('postCard.boostAction')"
            @click="openBoost"
          >
            <ThunderboltOutlined />
            <span>{{ t('postCard.boostAction') }}</span>
          </SC_PostActionBtn>

          <SC_PostActionBtn
            v-if="canEdit"
            type="button"
            :aria-label="t('postCard.editAction')"
            @click="openEdit"
          >
            <EditOutlined />
            <span>{{ t('postCard.editAction') }}</span>
          </SC_PostActionBtn>

          <SC_PostActionBtn
            v-if="isOwnPost && canDelete"
            type="button"
            :disabled="deleting"
            :aria-label="t('postCard.deleteAction')"
            @click="confirmDelete"
          >
            <DeleteOutlined />
            <span>{{ t('postCard.deleteAction') }}</span>
          </SC_PostActionBtn>

          <SC_PostViews
            v-if="viewsCount && !hasVideoDetails"
            :title="viewsLabel"
            :aria-label="viewsLabel"
            data-testid="post-views"
          >
            <EyeOutlined />
            {{ formatCompact(viewsCount) }}
          </SC_PostViews>
        </SC_PostActions>

        <PostCardComments
          v-if="!post.pending"
          :post="post"
          :target-comment-id="targetCommentId"
          :target-parent-id="targetParentId"
          :target-reply="targetReply"
          @collapsed="onCommentsCollapsed"
        />
      </template>
    </component>
  </SC_PostCard>
</template>

<script setup lang="ts">
import ArticleHeading from '@/ui/article/article-heading.vue'
import VideoDetails from '@/ui/video-details/video-details.vue'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  DeleteOutlined,
  ShareAltOutlined,
  EditOutlined,
  RetweetOutlined,
  AddToListIcon,
  RiseOutlined,
  ThunderboltOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  LockOutlined,
  PlayCircleOutlined,
  EyeOutlined,
  PushpinOutlined,
} from '@/components/icons'
import Dropdown from '@/components/dropdown'
import PostShareMenu from '@/b-components/content/post-share-menu/post-share-menu.vue'
import { isTxid } from '@/b-components/chain-info/chain-link'
import PostAudios from './components/post-audios/post-audios.vue'
import VideoPlayer from '@/b-components/content/video-player/video-player.vue'
import OfflineDownloadButton from '@/b-components/offline-video/offline-download-button.vue'
import StarRating from '@/b-components/content/post-card/components/star-rating/star-rating.vue'
import PostCardComments from '@/b-components/content/post-card/components/post-card-comments/post-card-comments.vue'
import Avatar from '@/components/avatar/avatar.vue'
import PostCardHeader from '@/b-components/content/post-card/components/post-card-header/post-card-header.vue'
import PostCardImages from '@/b-components/content/post-card/components/post-card-images/post-card-images.vue'
import PostCardContent from '@/b-components/content/post-card/components/post-card-content/post-card-content.vue'
import PostCardCategoriesTags from '@/b-components/content/post-card/components/post-card-categories-tags/post-card-categories-tags.vue'
import PostCardVideoPlaceholder from '@/b-components/content/post-card/components/post-card-video-placeholder/post-card-video-placeholder.vue'
import LinkPreviewList from '@/components/link-preview-list/link-preview-list.vue'
import LinkPreviewCard from '@/b-components/content/link-preview-card/link-preview-card.vue'
import PostCardPoll from '@/b-components/content/post-card/components/post-card-poll/post-card-poll.vue'
import type { AdaptedPost } from '@/types/adapted-post'
import TorBlockedNotice from '@/components/tor-blocked-notice'
import {
  SC_PostCard,
  SC_PostMedia,
  SC_PostTitle,
  SC_PostActions,
  SC_PostActionBtn,
  SC_PostCardYoutube,
  SC_VideoEmbedLink,
  SC_VideoEmbedLinkLabel,
  SC_RepostInnerCard,
  SC_RepostOriginalAuthor,
  SC_RepostOriginalAuthorInfo,
  SC_RepostOriginalAuthorName,
  SC_RepostOriginalAuthorTime,
  SC_RepostDeleted,
  SC_BoostedBadge,
  SC_PinnedBadge,
  SC_PendingBadge,
  SC_TxFailedNote,
  SC_TxFailedDismiss,
  SC_VisibilityBadge,
  SC_RestrictedNotice,
  SC_PostViews,
} from './styled'
import { formatCompact } from '@/features/media/studio-format'
import { userAvatar } from '@/services/user-names'
import { userMarkOf } from '@/services/user-marks'
import PaidPostNotice from '@/b-components/paid-subscription/paid-post-notice.vue'
import { autoplayEmbedUrl } from '@/helpers/common/video-embed-url'
import { openExternal } from '@/helpers/common/open-external'
import { DEFAULT_MAX_BLOCKS, DEFAULT_MAX_TEXT_LENGTH } from '@/features/posts/card/consts'
import type { PostCardProps } from './post-card-props'
import { usePostCard } from './use-post-card'
const props = withDefaults(defineProps<PostCardProps>(), {
  maxLength: DEFAULT_MAX_TEXT_LENGTH,
  maxBlocks: DEFAULT_MAX_BLOCKS,
  showFull: false,
  authorOverride: null,
  boosted: false,
  pinned: false,
  autoplayVideo: false,
  inModal: false,
  inFeed: false,
})

const emit = defineEmits<{
  like: [postId: string | number]
  comment: [postId: string | number]
  share: [postId: string | number]
  deleted: [postId: string]
  /** Ролик или трек доиграл (очередь проигрывания на странице поста). */
  'media-ended': []
}>()

const { t } = useI18n()
const isCollapsed = ref(true)
const postCardRef = ref<{ $el?: HTMLElement } | HTMLElement | null>(null)
const {
  isOwnPost,
  canEdit,
  canRepost,
  openRepost,
  canAddToList,
  addToListLabel,
  openAddToList,
  openEdit,
  postId,
  audios,
  poll,
  canDelete,
  deleting,
  deleted,
  confirmDelete,
  canReport,
  onReportPost,
  canBlockAuthor,
  isAuthorBlocked,
  onBlockAuthor,
  openChainInfo,
  canPin,
  isPinned,
  togglePin,
  canBoost,
  openBoost,
  shareMenuOpen,
  postUrl,
  chatLink,
  embedCode,
  shareText,
  averageRating,
  decodedTitle,
  videoPlayerRef,
  mediaBlocked,
  prefs,
  youtubeEmbeddable,
  chapters,
  handleSeekTimecode,
  visiblePreviewItems,
  canDownload,
  downloadQualities,
  viewsCount,
  viewsLabel,
  isRepost,
  cover,
  hasMedia,
  repostAuthorName,
  restriction,
  restrictedAuthor,
  pendingLabel,
  dismissFailed,
  visibilityLabel,
  postHref,
  opensArticle,
  openPost,
  originalAuthorFormattedTime,
} = usePostCard(props, (id) => emit('deleted', id))
const hasVideoDetails = computed(
  () => props.post.type === 'video' && !!props.post.videoUrl && !props.post.images?.length
)
function setPlayer(value: unknown) {
  videoPlayerRef.value = value as typeof videoPlayerRef.value
}

function handleRatingError(error: unknown): void {
  console.error('Failed to submit rating:', error)
}
/** При сворачивании комментариев скроллим к карточке поста. */
function onCommentsCollapsed(): void {
  nextTick(() => {
    const r = postCardRef.value
    const el = r && ('$el' in r ? r.$el : r)
    if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
      ;(el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  })
}
defineExpose({ replay: () => videoPlayerRef.value?.seekTo?.(0) })
</script>
