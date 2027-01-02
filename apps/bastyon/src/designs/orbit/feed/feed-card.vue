<script setup lang="ts">
import ArticleHeading from '@/ui/article/article-heading.vue'
import VideoDetails from '@/ui/video-details/video-details.vue'
import { usePostStatus } from '@/features/posts/card/use-post-status'
import { computed, ref } from 'vue'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { publicPostUrl, publicProfileUrl } from '@/helpers/common/share-origin'
import { getPostShareId } from '@/features/posts/card/helpers'
import { usePollVotesStore } from '@/stores/poll-votes-store'
import { isTxid } from '@/helpers/content/txid'
import { parsePoll } from '@/helpers/content/poll'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/blockchain'
import { usePostsStore } from '@/stores/posts-store'
import { canDownloadPost } from '@/services/offline-video/offline-source'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import DownloadButton from '../downloads/download-button.vue'
import PostMenu from '../actions/post-menu.vue'
import PostRating from '../actions/post-rating.vue'
import LastComment from '../post/last-comment.vue'
import PostBookmark from '../post/post-bookmark.vue'
import PhotoGrid from '../media/photo-grid.vue'
import ArticleBody from '../media/article-body.vue'
import LinkList from '../media/link-list.vue'
import ShareDialog from '../post/share-dialog.vue'
import { orbitPath } from '../post/content-links'
import { useI18n } from 'vue-i18n'
import {
  Award,
  ArrowUpRight,
  BadgeCheck,
  Clock3,
  CircleAlert,
  Pin,
  CirclePlay,
  Eye,
  Headphones,
  Link2,
  LockKeyhole,
  MessageCircle,
  Repeat2,
  Share2,
} from '@lucide/vue'
import type { AdaptedPost } from '@/types/adapted-post'
import { formatTimeCompact, formatDateTimeFromString } from '@/helpers/common/date-formatter'
import { formatCompact } from '@/features/media/studio-format'
import { formatTopCount, formatTopReputation } from '@/helpers/common/top-format'
import OrbitButton from '../controls/orbit-button.vue'
import CategoryIcon from '../categories/category-icon.vue'
import { useFeedCard } from './use-feed-card'
import { SC_Chips } from './styled'
import { SC_Post, SC_Author, SC_Footer } from './card.styled'
// Карточка может сменить владельца сессии прямо при открытии ленты.
// В WebKit отложенный импорт оставлял закрытый пост без предложения подписки.
import PaidPostNotice from '../money/subscriptions/paid-post-notice.vue'
import { OrbitAlbum, AudioMenu, OrbitPlayer } from './async-media'

const prefs = useAppPreferencesStore()
const props = defineProps<{
  post: AdaptedPost
  boosted?: boolean
  pinned?: boolean
  full?: boolean
  page?: boolean
  autoplayVideo?: boolean
  embed?: boolean
}>()
const { t } = useI18n()
const emit = defineEmits<{ read: []; filter: []; mediaEnded: []; mediaPlay: [] }>()
const router = useRouter()
const auth = useAuthStore()
const downloadLogin = ref(false)
const sharing = ref(false)
const id = computed(() => getPostShareId(props.post))
const posts = usePostsStore()
const reputation = computed(() => formatTopReputation(props.post.author.reputation))
const local = computed(() => props.post.pending || props.post.txFailed)
const { pendingLabel, visibilityLabel, dismissFailed } = usePostStatus(props)
const published = computed(
  () =>
    !props.embed &&
    !local.value &&
    !restriction.value &&
    !props.post.repostDeleted &&
    !!props.post.author.address &&
    isTxid(id.value)
)
const account = computed(() =>
  published.value && auth.isUserAuthenticated ? auth.getUserAddress : null
)
const pollVotes = usePollVotesStore()
// Нода включает голоса в счетчик. Не запрашиваем все обсуждения при прокрутке.
const commentCount = computed(() => {
  if (poll.value && pollVotes.voteComments[id.value] === undefined) return null
  return Math.max(0, props.post.comments - pollVotes.voteCommentsFor(id.value))
})
const poll = computed(() => parsePoll(props.post.settings?.poll))
function navigate(event: MouseEvent) {
  const path = (event.currentTarget as HTMLAnchorElement).getAttribute('href')
  if (
    !path?.startsWith('#/') ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.metaKey
  )
    return
  event.preventDefault()
  void router.push(path.slice(1))
}
function open(event: MouseEvent) {
  if (props.full) return navigate(event)

  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  event.preventDefault()
  emit('read')
}
function openTeaser(e: MouseEvent) {
  if (
    props.full ||
    props.post.type !== 'article' ||
    (e.target as Element)?.closest('a') ||
    window.getSelection()?.toString()
  )
    return
  open(e)
}
const {
  rich,
  restriction,
  avatar,
  images,
  fragments,
  audios,
  video,
  downloadQualities,
  viewsCount,
  viewsLabel,
  viewsLive,
  videoPlayerRef,
  chapters,
  handleSeekTimecode,
  canExpand,
  link,
  href: clientPath,
  displayItems,
  handleTagClick,
  expanded,
  feedback,
  copy,
} = useFeedCard(
  () => props.post,
  () => !!props.full
)
const clientUrl = computed(() => publicPostUrl(id.value))
const href = computed(() => (props.embed ? clientUrl.value : orbitPath(clientPath.value)))
const profile = computed(() =>
  props.embed || !props.post.author.address
    ? publicProfileUrl(props.post.author.address)
    : router.resolve({ name: 'profile', params: { userName: props.post.author.address } }).href
)
const cover = computed(() =>
  props.post.type === 'article' && props.post.title && images.value.length === 1
    ? images.value[0]
    : undefined
)
const hasVideoDetails = computed(() => !!video.value && props.post.type === 'video')
function setPlayer(value: unknown) {
  videoPlayerRef.value = value as typeof videoPlayerRef.value
}
function filterBy(item: Parameters<typeof handleTagClick>[0]) {
  handleTagClick(item)
  emit('filter')
}
defineExpose({ replay: () => videoPlayerRef.value?.seekTo?.(0) })
</script>
<template>
  <SC_Post v-if="posts.isPostDeleted(id)" role="status">{{ t('postCard.deleted') }}</SC_Post>
  <SC_Post v-else class="post-card" :data-reader="full && !page">
    <SC_Author>
      <a @click="navigate" :href="profile" :target="embed ? '_top' : undefined" rel="noopener">
        <b
          ><img
            v-if="avatar"
            :src="avatar"
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            @error="($event.target as HTMLImageElement).hidden = true"
          />{{ post.author.letter }}</b
        >
        <span
          ><strong
            >{{ post.author.name }} <BadgeCheck v-if="post.author.verified" :size="16"
          /></strong>
          <span class="meta">
            <time :datetime="post.timestamp" :title="formatDateTimeFromString(post.timestamp)">{{
              formatTimeCompact(Date.parse(post.timestamp) / 1000)
            }}</time>
            <span
              v-if="post.author.reputation"
              class="rep"
              :title="t('search.reputation', { n: reputation })"
              ><Award :size="13" aria-hidden="true" /><span class="visually-hidden">{{
                t('profile.reputation') + ' '
              }}</span
              >{{ reputation }}</span
            >
          </span>
        </span>
      </a>
      <PostBookmark v-if="account" :id="id" :key="id" />
      <PostMenu v-if="account" :post="post" :key="account + ':' + id + ':' + post.author.address" />
      <a
        v-if="!page && !local"
        class="open"
        @click="open"
        :href="href"
        :aria-label="t(full ? 'postCard.openAsPage' : 'postCard.openPost')"
        :title="t(full ? 'postCard.openAsPage' : 'postCard.openPost')"
        ><ArrowUpRight :size="20"
      /></a>
    </SC_Author>
    <small v-if="pinned" class="boost" data-testid="post-pinned"
      ><Pin :size="14" /> {{ t('postCard.pinned') }}</small
    >
    <div v-if="post.txFailed" class="failed" role="alert" data-testid="post-tx-failed">
      <strong><CircleAlert :size="16" /> {{ t('postMsg.txFailed') }}</strong>
      <p>{{ t('postMsg.txFailedHint') }}</p>
      <OrbitButton
        v-if="auth.getUserAddress === post.author.address"
        variant="ghost"
        @click="dismissFailed"
        >{{ t('postMsg.txFailedDismiss') }}</OrbitButton
      >
    </div>
    <small v-else-if="post.pending" role="status" data-testid="post-tx-pending"
      ><Clock3 :size="14" /> {{ pendingLabel }}</small
    >
    <small v-if="visibilityLabel && !restriction"
      ><LockKeyhole :size="14" /> {{ visibilityLabel }}</small
    >
    <small v-if="boosted" class="boost">{{ t('postCard.boosted') }}</small>
    <PaidPostNotice
      v-if="!embed && restriction?.reason === 'paid' && restriction.author"
      :author="restriction.author"
    />
    <p v-else-if="restriction">
      <LockKeyhole :size="17" /> {{ t('postCard.restricted.' + restriction.reason) }}
    </p>
    <p v-else-if="post.repostDeleted">{{ t('postCard.repostDeleted') }}</p>
    <template v-else>
      <a
        v-if="post.repost"
        @click="navigate"
        class="origin"
        :href="
          embed ? publicPostUrl(post.repost) : orbitPath('/post/' + encodeURIComponent(post.repost))
        "
        :target="embed ? '_top' : undefined"
        rel="noopener"
        ><Repeat2 :size="17" />{{ post.repostAuthor?.name || t('postCard.openPost') }}</a
      >
      <OrbitAlbum
        v-if="audios.length"
        :key="id"
        :post="post"
        :title="post.title || post.author.name"
        :audios="audios"
        :expanded="full"
        :embed="embed"
      />
      <OrbitPlayer
        v-if="video"
        :key="video"
        :ref="setPlayer"
        :video-url="video"
        :is-audio="post.type === 'audio'"
        :audio-id="post.type === 'audio' ? id : ''"
        :autoplay="!embed && (autoplayVideo || prefs.videoAutoplay)"
        @ended="emit('mediaEnded')"
        @play="emit('mediaPlay')"
        :title="post.title || post.author.name"
        :artist="post.author.name"
        :chapters="chapters"
        :pause-offscreen="!full"
      />
      <VideoDetails
        v-if="hasVideoDetails"
        :views="viewsLabel"
        :compact="!full && !viewsLive && viewsCount ? formatCompact(viewsCount) : undefined"
        :qualities="downloadQualities"
        :post="published && canDownloadPost(post) ? post : undefined"
        :request-login="() => (downloadLogin = true)"
      />
      <OrbitDialog v-if="downloadLogin" v-model:open="downloadLogin" :title="t('header.signIn')">
        <a href="/">{{ t('header.signIn') }}</a>
      </OrbitDialog>
      <ArticleHeading v-if="cover" :image="cover" :title="post.title">
        <h2 dir="auto">
          <template v-if="full || local">{{ post.title }}</template>
          <a v-else :href="href" @click="open">{{ post.title }}</a>
        </h2>
      </ArticleHeading>
      <PhotoGrid
        v-else-if="images.length && !video"
        :images="images"
        :cover="!full && post.type === 'article'"
        @read="emit('read')"
      />
      <div
        v-if="!cover && (post.title || (viewsCount && !hasVideoDetails))"
        class="caption"
        :class="{ full }"
      >
        <h2 v-if="post.title">
          <template v-if="page || local">{{ post.title }}</template
          ><a v-else :href="href" @click="open">{{ post.title }}</a>
        </h2>
        <span
          v-if="viewsCount && !hasVideoDetails"
          class="views"
          data-testid="post-views"
          role="img"
          :title="viewsLabel"
          :aria-label="viewsLabel"
        >
          <Headphones v-if="post.type === 'audio'" :size="16" aria-hidden="true" />
          <Eye v-else :size="16" aria-hidden="true" />
          {{ full || viewsLive ? viewsLabel : formatCompact(viewsCount) }}
        </span>
      </div>
      <ArticleBody v-if="full && rich" :content="post.content" :embed="embed" />
      <p
        v-else-if="fragments.length"
        :data-post-selection="
          full || (post.type !== 'article' && (!canExpand || expanded)) ? '' : undefined
        "
        dir="auto"
        :class="{ teaser: !full && post.type === 'article' }"
        @click="openTeaser"
      >
        <template v-for="(part, index) in fragments" :key="index"
          ><a
            v-if="part.href"
            @click="navigate"
            :href="embed && part.href.startsWith('#/') ? part.href.slice(1) : part.href"
            :target="part.external ? '_blank' : embed ? '_top' : undefined"
            rel="noopener noreferrer ugc"
            draggable="false"
            >{{ part.text }}</a
          ><button
            v-else-if="part.seconds !== undefined"
            class="timecode"
            type="button"
            @click.stop="handleSeekTimecode(part.seconds)"
          >
            {{ part.text }}</button
          ><template v-else>{{ part.text }}</template></template
        >
      </p>
      <OrbitButton
        v-if="canExpand && post.type !== 'article'"
        variant="soft"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
        >{{ t(expanded ? 'comments.collapse' : 'postCard.showFull') }}</OrbitButton
      >
      <a
        v-if="
          !local &&
          !video &&
          !audios.length &&
          (post.type === 'video' || post.type === 'audio' || (!full && post.type === 'article'))
        "
        class="origin"
        :href="post.type === 'article' ? href : clientUrl"
        @click="post.type === 'article' && open($event)"
        :target="embed ? '_top' : undefined"
        rel="noopener"
      >
        <CirclePlay v-if="post.type === 'video'" :size="20" /><Headphones
          v-else-if="post.type === 'audio'"
          :size="20"
        /><ArrowUpRight v-else :size="20" />
        {{
          t(
            post.type === 'video'
              ? 'postCard.videoTitle'
              : post.type === 'audio'
                ? 'sidebarData.tabs.audio'
                : 'postCard.readArticle'
          )
        }}
      </a>
      <a
        v-else-if="link"
        class="origin"
        :href="link"
        target="_blank"
        rel="noopener noreferrer ugc"
        draggable="false"
        >{{ link }}</a
      >
      <LinkList :key="id" :post="post" />
      <a
        v-if="!local && poll && (!full || embed)"
        class="origin"
        :href="href"
        :target="embed ? '_top' : undefined"
        rel="noopener"
        @click="open"
        >{{ t('poll.label') }} - {{ poll.title }}</a
      >
      <SC_Chips v-if="!embed && displayItems.length">
        <button
          v-for="item in displayItems"
          :key="item.type + ':' + (item.id || item.name)"
          type="button"
          @click="filterBy(item)"
        >
          <CategoryIcon v-if="item.id" :id="item.id" />{{ item.id ? item.name : '#' + item.name }}
        </button>
      </SC_Chips>
    </template>
    <a v-if="embed" class="origin" :href="clientUrl" target="_top" rel="noopener"
      ><ArrowUpRight :size="18" />{{ t('embed.viewOnBastyon') }}</a
    >
    <SC_Footer v-else-if="!local">
      <DownloadButton v-if="published && canDownloadPost(post)" :key="id" :post="post" />
      <AudioMenu
        v-if="post.type === 'audio' && (video || audios.length)"
        :album="!!audios.length"
        :post="post"
      />
      <PostRating
        v-if="published"
        :key="(account || '') + id"
        :share-id="id"
        :content-author-address="post.author.address"
        :rating="post.ratingStars"
        :voters-count="post.scoreCnt"
        :score-sum="post.scoreSum"
        :user-vote="post.myVal"
        :disabled="!account"
      />
      <div class="post-actions">
        <a
          v-if="!page && !restriction && !post.repostDeleted"
          @click="navigate"
          :href="href + '?discussion=1'"
          :aria-label="
            commentCount === null
              ? t('explorerStats.series.comments')
              : t('comments.expand', { count: commentCount })
          "
          ><MessageCircle :size="18" />{{
            commentCount === null ? '' : formatTopCount(commentCount)
          }}</a
        >
        <OrbitButton
          variant="ghost"
          :icon-label="t('postCard.copyLink')"
          :title="t('postCard.copyLink')"
          @click="copy"
          ><Link2 :size="19"
        /></OrbitButton>
        <OrbitButton
          v-if="isTxid(id)"
          variant="ghost"
          :icon-label="t('postCard.shareAction')"
          :title="t('postCard.shareAction')"
          @click="sharing = true"
          ><Share2 :size="17"
        /></OrbitButton>
      </div>
    </SC_Footer>
    <LastComment
      :key="(account || '') + id + post.lastComment?.id"
      v-if="published && !full && post.lastComment && post.comments > 0"
      :post="post"
      :href="href"
    />
    <ShareDialog
      v-if="sharing"
      :chat="!!account"
      :id="id"
      :label="restriction || post.repostDeleted ? 'Bastyon' : post.title || post.author.name"
      @close="sharing = false"
    />
    <slot v-if="!local && !restriction && !post.repostDeleted" />
    <small v-if="feedback" role="status">{{ t(feedback) }}</small>
  </SC_Post>
</template>
