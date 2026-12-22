import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { useShareToChat } from '@/composables/use-share-to-chat'
import { copyText } from '@/helpers/common/clipboard'
import { chatLinks, publicProfileUrl } from '@/helpers/common/share-origin'

export function useProfileShare(props: { address: string; name?: string }) {
  const { t } = useI18n()
  const { canShareToChat, shareToChat } = useShareToChat()
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const link = (): string => publicProfileUrl(props.address, props.name)

  async function share(key: string | number) {
    if (key === 'chat') {
      shareToChat({ link: chatLinks.profile(props.address), title: props.name || props.address })
    } else if (key === 'copy') {
      const url = link()
      if (await copyText(url))
        appToast.success({ message: t('profile.linkCopied'), description: url })
      else appToast.error({ message: t('postCard.shareFailed') })
    } else if (key === 'native') {
      try {
        await navigator.share({ url: link(), text: props.name || props.address })
      } catch (e) {
        // AbortError — закрыли системный диалог, это не ошибка.
        if (e instanceof Error && e.name !== 'AbortError') {
          appToast.error({ message: t('postCard.shareFailed') })
        }
      }
    }
  }

  return { share, canShareToChat, canNativeShare }
}
