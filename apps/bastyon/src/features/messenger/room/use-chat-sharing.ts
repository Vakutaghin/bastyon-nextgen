import { openExternal } from '@/helpers/common/open-external'
import { SHARE_TARGETS } from '@/helpers/common/share-targets'
import { isMobile } from '@mobile/utils/platform'
import { shareDeviceFiles } from '@/helpers/ipfs/ipfs-save-sinks'
import { saveBlobToDevice } from '@/helpers/common/save-to-device'
import { copyText } from '@/helpers/common/clipboard'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { shareMessageText } from '@/features/messenger/lib/share-to-chat'
import { useChatPicker } from '../use-chat-picker'
import { tooLargeForChat } from './too-large-for-chat'
export function useChatSharing() {
  const { t } = useI18n()
  const picker = useChatPicker({ tooLargeForChat, canOpenChat: true })
  const { shareStore, comment } = picker
  const canNativeShare = computed(() => {
    if (isMobile()) return true
    if (typeof navigator.share !== 'function') return false
    const files = shareStore.target?.files?.map((f) => f.file)
    return !files?.length || !!navigator.canShare?.({ files })
  })
  const fallbackFiles = computed(() => (canNativeShare.value ? [] : shareStore.target?.files || []))
  async function shareTelegram() {
    const target = shareStore.target
    const telegram = SHARE_TARGETS.find((s) => s.key === 'telegram')
    if (!telegram || !target || target.secret || target.files?.length) return
    const url = target.conversation ? '' : target.link
    const text = target.conversation ? shareMessageText(target.link, comment.value) : comment.value
    await openExternal(telegram.buildUrl(url, text))
  }
  async function saveFile(file: File) {
    if ((await saveBlobToDevice(file, file.name)) === 'failed')
      appToast.error({ message: t('postCard.shareFailed') })
  }

  /** Ссылка «как есть»: та же, что ушла бы в чат. */
  async function copyLink(): Promise<void> {
    const link = shareStore.target?.link
    if (!link) return
    if (await copyText(link)) {
      appToast.success({ message: t('shareToChat.copied'), description: link })
      shareStore.close()
    } else {
      appToast.error({ message: t('postCard.shareFailed') })
    }
  }

  async function nativeShare(): Promise<void> {
    const target = shareStore.target
    if (!target) return
    try {
      const files = target.files?.map((f) => f.file)
      const text = target.conversation
        ? shareMessageText(target.link, comment.value).trim()
        : target.title
      if (isMobile()) {
        if (files?.length) await shareDeviceFiles(files, text || '')
        else
          await (
            await import('@capacitor/share')
          ).Share.share({ text, url: target.conversation ? undefined : target.link })
      } else if (files?.length) await navigator.share({ files, text })
      else if (target.conversation) await navigator.share({ text })
      else await navigator.share({ url: target.link, text })
      if (shareStore.target === target) shareStore.close()
    } catch (e) {
      // AbortError — закрыли системный диалог: остаёмся в окне.
      if (e instanceof Error && e.name !== 'AbortError') {
        appToast.error({ message: t('postCard.shareFailed') })
      }
    }
  }

  return {
    ...picker,
    t,
    canNativeShare,
    fallbackFiles,
    shareTelegram,
    saveFile,
    copyLink,
    nativeShare,
  }
}
