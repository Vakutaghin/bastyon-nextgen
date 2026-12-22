<template>
  <SC_ShareMenu>
    <!-- В чат Bastyon: ссылка формата bastyon.com — там она становится карточкой поста. -->
    <SC_ShareItem
      v-if="chatLink && canShareToChat"
      type="button"
      data-testid="share-to-chat-action"
      @click="sendToChat"
    >
      <SC_ShareIcon><SendOutlined /></SC_ShareIcon>
      {{ t('shareToChat.action') }}
    </SC_ShareItem>

    <SC_ShareItem type="button" @click="copyLink">
      <SC_ShareIcon><CopyOutlined /></SC_ShareIcon>
      {{ t('postCard.copyLink') }}
    </SC_ShareItem>

    <SC_ShareItem v-if="embedCode" type="button" @click="copyEmbed">
      <SC_ShareIcon><CodeOutlined /></SC_ShareIcon>
      {{ t('postCard.copyEmbed') }}
    </SC_ShareItem>

    <SC_ShareItem v-if="canNativeShare" type="button" @click="nativeShare">
      <SC_ShareIcon><ShareAltOutlined /></SC_ShareIcon>
      {{ t('postCard.shareVia') }}
    </SC_ShareItem>

    <SC_ShareDivider />

    <SC_ShareItem
      v-for="target in SHARE_TARGETS"
      :key="target.key"
      type="button"
      @click="openShareTarget(target)"
    >
      <SC_ShareIcon :color="target.color">
        <component :is="target.icon" />
      </SC_ShareIcon>
      {{ target.label }}
    </SC_ShareItem>

    <!-- Свой пост: закрепить первым в профиле или открепить (accSet, как в старом клиенте). -->
    <template v-if="canPin">
      <SC_ShareDivider />
      <SC_ShareItem type="button" data-testid="post-pin" @click="onPin">
        <SC_ShareIcon>
          <UnpinOutlined v-if="isPinned" />
          <PushpinOutlined v-else />
        </SC_ShareIcon>
        {{ isPinned ? t('postCard.unpinAction') : t('postCard.pinAction') }}
      </SC_ShareItem>
    </template>

    <template v-if="canChainInfo">
      <SC_ShareDivider />
      <SC_ShareItem type="button" @click="onChainInfo">
        <SC_ShareIcon><BlockOutlined /></SC_ShareIcon>
        {{ t('chainInfo.action') }}
      </SC_ShareItem>
    </template>

    <SC_ShareDivider v-if="canReport || canBlock" />
    <SC_ShareItem v-if="canReport" type="button" class="share-item--danger" @click="onReport">
      <SC_ShareIcon><FlagOutlined /></SC_ShareIcon>
      {{ t('report.action') }}
    </SC_ShareItem>
    <SC_ShareItem
      v-if="canBlock"
      type="button"
      :class="{ 'share-item--danger': !isBlocked }"
      data-testid="post-block-author"
      @click="onBlock"
    >
      <SC_ShareIcon><StopOutlined /></SC_ShareIcon>
      {{ isBlocked ? t('postCard.unblockAuthor') : t('postCard.blockAuthor') }}
    </SC_ShareItem>
  </SC_ShareMenu>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { openExternal } from '@/helpers/common/open-external'
import { useI18n } from 'vue-i18n'
import {
  BlockOutlined,
  CodeOutlined,
  CopyOutlined,
  ShareAltOutlined,
  FlagOutlined,
  StopOutlined,
  PushpinOutlined,
  SendOutlined,
  UnpinOutlined,
} from '@/components/icons'
import { useShareToChat } from '@/composables/use-share-to-chat'
import { appToast } from '@/services/toast/app-toast'
import {
  BRAND_COLORS,
  FacebookLogo,
  RedditLogo,
  TelegramLogo,
  WhatsAppLogo,
  XLogo,
} from '@/components/icons/brands'

import { SHARE_TARGETS as targets, type ShareTarget } from '@/helpers/common/share-targets'
import { SC_ShareMenu, SC_ShareItem, SC_ShareIcon, SC_ShareDivider } from './styled'

const brands = {
  telegram: { icon: TelegramLogo, color: BRAND_COLORS.telegram },
  twitter: { icon: XLogo, color: 'currentColor' },
  facebook: { icon: FacebookLogo, color: BRAND_COLORS.facebook },
  reddit: { icon: RedditLogo, color: BRAND_COLORS.reddit },
  whatsapp: { icon: WhatsAppLogo, color: BRAND_COLORS.whatsapp },
}
const SHARE_TARGETS = targets.map((target) => ({ ...target, ...brands[target.key] }))

const props = defineProps<{
  url: string
  text: string
  /** Ссылка для чата (share-origin `chatLinks`); нет — пункта «Отправить в чат» нет. */
  chatLink?: string
  canReport?: boolean
  /** «Заблокировать автора» — чужой пост, человек вошёл (как в меню поста старого клиента). */
  canBlock?: boolean
  /** Автор уже заблокирован: пункт снимает блокировку. */
  isBlocked?: boolean
  /** Пункт «В блокчейне» — у опубликованного поста с txid. */
  canChainInfo?: boolean
  /** Код вставки на сайт (share-origin publicEmbedCode); нет — пункта нет. */
  embedCode?: string
  /** «Закрепить в профиле» — у своего опубликованного поста. */
  canPin?: boolean
  /** Пост уже закреплён: пункт открепляет. */
  isPinned?: boolean
}>()
const emit = defineEmits<{
  (e: 'done'): void
  (e: 'report'): void
  (e: 'block'): void
  /** «В блокчейне»: что записано о посте. */
  (e: 'chainInfo'): void
  /** Закрепить или открепить свой пост. */
  (e: 'pin'): void
}>()

const { t } = useI18n()
const { canShareToChat, shareToChat } = useShareToChat()

function sendToChat(): void {
  if (props.chatLink) shareToChat({ link: props.chatLink, title: props.text })
  emit('done')
}

const canNativeShare = computed<boolean>(
  () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
)

async function copyLink(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.url)
    appToast.success({ message: t('postCard.linkCopied'), description: props.url })
  } catch {
    appToast.error({ message: t('postCard.shareFailed') })
  } finally {
    emit('done')
  }
}

async function copyEmbed(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.embedCode ?? '')
    appToast.success({ message: t('postCard.embedCopied') })
  } catch {
    appToast.error({ message: t('postCard.shareFailed') })
  } finally {
    emit('done')
  }
}

async function nativeShare(): Promise<void> {
  try {
    await navigator.share({ url: props.url, text: props.text })
  } catch (e) {
    // AbortError — пользователь закрыл системный диалог, это не ошибка.
    if (e instanceof Error && e.name !== 'AbortError') {
      appToast.error({ message: t('postCard.shareFailed') })
    }
  } finally {
    emit('done')
  }
}

function openShareTarget(target: ShareTarget): void {
  const href = target.buildUrl(props.url, props.text)
  // Через общий openExternal: в десктопной сборке window.open — no-op (V40).
  void openExternal(href)
  emit('done')
}

function onChainInfo(): void {
  emit('chainInfo')
  emit('done')
}

function onReport(): void {
  emit('report')
  emit('done')
}

function onBlock(): void {
  emit('block')
  emit('done')
}

function onPin(): void {
  emit('pin')
  emit('done')
}
</script>
