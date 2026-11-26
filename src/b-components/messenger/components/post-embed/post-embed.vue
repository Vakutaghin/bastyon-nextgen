<template>
  <SC_EmbedWrap>
    <!-- ➀ Загрузка -->
    <SC_Loading v-if="isLoading">
      <SC_Spinner />
      <span>{{ t('chat.postLoading') }}</span>
    </SC_Loading>

    <!-- ➁ Ошибка/нет такого поста — даём fallback-ссылку -->
    <SC_FailedHint
      v-else-if="isError || isMissing || !post"
      :href="httpsUrl"
      target="_blank"
      rel="noopener noreferrer"
    >
      <span aria-hidden="true">🔗</span>
      <span>{{ t('chat.postInBastyon') }}</span>
      <SC_ShortTxid>{{ shortTxid }}</SC_ShortTxid>
    </SC_FailedHint>

    <!-- ➂ Успех — компактная карточка -->
    <SC_PostEmbed v-else @click="openPost">
      <SC_Header>
        <SC_Avatar>
          <SC_AvatarImg
            v-if="avatarUrl"
            :src="avatarUrl"
            :alt="post.author.name"
            loading="lazy"
            @error="avatarFailed = true"
            v-show="!avatarFailed"
          />
          <span v-if="!avatarUrl || avatarFailed">{{ post.author.letter }}</span>
        </SC_Avatar>
        <SC_HeaderInfo>
          <SC_AuthorName :title="post.author.name">{{ post.author.name }}</SC_AuthorName>
          <SC_BadgeRow>
            <span v-if="isVideoTarget" :title="t('chat.videoPost')">🎬</span>
            <span>{{ formattedDate }}</span>
          </SC_BadgeRow>
        </SC_HeaderInfo>
      </SC_Header>

      <!-- Пост не для этого читателя: в чате видно только, что он закрыт. -->
      <SC_Body v-if="restriction">
        <SC_Snippet>🔒 {{ t(`postCard.visibility.${restriction}`) }}</SC_Snippet>
      </SC_Body>

      <SC_Thumb v-else-if="thumbnailUrl" :aspect="thumbAspect">
        <SC_ThumbImg :src="thumbnailUrl" :alt="post.title || 'post image'" loading="lazy" />
        <SC_VideoBadge v-if="isVideoTarget">
          <SC_VideoIcon />
        </SC_VideoBadge>
      </SC_Thumb>

      <SC_Body v-if="!restriction && (post.title || snippet)">
        <SC_Title v-if="post.title">{{ post.title }}</SC_Title>
        <SC_Snippet v-if="snippet">{{ snippet }}</SC_Snippet>
      </SC_Body>
    </SC_PostEmbed>

    <!-- Ссылку на пост — скопировать, не открывая его и не выделяя текст сообщения. -->
    <SC_CopyLink
      v-if="!isLoading"
      type="button"
      data-testid="post-embed-copy-link"
      :title="t('chat.copyPostLinkTitle')"
      :aria-label="t('chat.copyPostLinkTitle')"
      @click.stop="copyPostLink"
    >
      <LinkIcon />
      <span>{{ t('chat.copyPostLink') }}</span>
    </SC_CopyLink>
  </SC_EmbedWrap>
</template>

<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { LinkIcon } from '@/components/icons'
import { appToast } from '@/b-components/app-toast'
import { copyText } from '@/helpers/common/clipboard'
import { useModalStore } from '@/stores/modal-store'
import { resolveImageUrl } from '@/helpers/common/url-transformer'
import { formatDateTimeFull } from '@/helpers/common/date-formatter'
import { usePostByTxid } from './use-post-by-txid'
import { usePostRestriction } from '@/b-components/content/post-card/use-post-restriction'
import { postVisibilityOf } from '@/helpers/content/post-visibility'
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import { toBasytonHttpsUrl, type BastyonLinkTarget } from '../../lib/bastyon-link'
import { postPlainText } from '../../lib/channels'
import {
  SC_EmbedWrap,
  SC_CopyLink,
  SC_PostEmbed,
  SC_Header,
  SC_Avatar,
  SC_AvatarImg,
  SC_HeaderInfo,
  SC_AuthorName,
  SC_BadgeRow,
  SC_Body,
  SC_Title,
  SC_Snippet,
  SC_Thumb,
  SC_ThumbImg,
  SC_VideoBadge,
  SC_VideoIcon,
  SC_Loading,
  SC_Spinner,
  SC_FailedHint,
  SC_ShortTxid,
} from './styled'

const props = defineProps<{
  target: BastyonLinkTarget
}>()

const { t } = useI18n()
const modalStore = useModalStore()

const txidRef = toRef(() => props.target.txid)
const { post, isLoading, isError, isMissing } = usePostByTxid(txidRef)

const isVideoTarget = computed(() => props.target.isVideo)

// Видимость — как в ленте: пост для подписчиков или платных подписчиков
// показывает текст и картинку только тем, кому он открыт.
const restrictionOf = usePostRestriction()
const restriction = computed(
  () =>
    (post.value && restrictionOf(post.value.author?.address, post.value.settings?.f)?.reason) ||
    null
)
const paidSubscriptions = usePaidSubscriptionsStore()
watch(post, (p) => {
  const author = p?.author?.address
  if (!author || postVisibilityOf(p?.settings?.f) !== 'paid') return
  void paidSubscriptions.ensurePrice(author)
  void paidSubscriptions.ensureMyPayments()
})

const shortTxid = computed(() => {
  const txid = props.target.txid
  return `${txid.slice(0, 6)}…${txid.slice(-4)}`
})

const httpsUrl = computed(() => toBasytonHttpsUrl(props.target))

const avatarFailed = ref(false)
const avatarUrl = computed<string | undefined>(() => {
  if (!post.value?.author?.avatar) return undefined
  return resolveImageUrl(post.value.author.avatar) || undefined
})

const thumbnailUrl = computed<string | undefined>(() => {
  if (!post.value) return undefined
  const firstImage = post.value.images?.[0]
  if (firstImage) return resolveImageUrl(firstImage) || undefined
  return undefined
})

const thumbAspect = computed<string>(() => {
  return isVideoTarget.value ? '16 / 9' : '4 / 3'
})

const formattedDate = computed<string>(() => {
  if (!post.value?.timestamp) return ''
  const ts = Math.floor(new Date(post.value.timestamp).getTime() / 1000)
  return formatDateTimeFull(ts) || ''
})

/**
 * Превью текста одной строкой, до ~200 знаков. У статьи текст — блоки
 * Editor.js: раньше в превью попадал их JSON (`{"time":…,"blocks":…`).
 */
const snippet = computed<string>(() => {
  if (!post.value) return ''
  let text = postPlainText(post.value)
  // Статья часто начинается своим же заголовком — он уже стоит над превью.
  const title = post.value.title?.trim()
  if (title && text.startsWith(title)) text = text.slice(title.length).trim()
  if (text.length <= 200) return text
  return text.slice(0, 200).trimEnd() + '…'
})

const openPost = () => {
  if (!post.value) return
  modalStore.openPostModal(post.value as Parameters<typeof modalStore.openPostModal>[0])
}

async function copyPostLink(): Promise<void> {
  const url = httpsUrl.value
  if (await copyText(url)) {
    appToast.success({ message: t('chat.postLinkCopied'), description: url })
  } else {
    appToast.error({ message: t('chat.postLinkCopyFailed') })
  }
}
</script>
