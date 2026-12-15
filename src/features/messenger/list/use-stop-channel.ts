import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerChannelsStore } from '@/features/messenger/store/messenger-channels-store'
import { channelChatId } from '@/features/messenger/lib/channels'

/**
 * «Не читать в мессенджере»: канал уходит из списка сразу, без вопроса —
 * вернуть можно нажатием на тост (или снова из профиля).
 */
export function useStopChannel(): (address: string, name: string) => void {
  const store = useMessengerStore()
  const channels = useMessengerChannelsStore()

  return (address, name) => {
    if (store.activeChatId === channelChatId(address)) store.activeChatId = null
    const owner = channels.owner
    channels.setChannel(address, false)
    appToast.info({
      key: `channel-stop-${address}`,
      message: t('messenger.channel.stopped', { name }),
      description: t('messenger.channel.undoHint'),
      onClick: () => {
        if (channels.owner !== owner) return
        channels.setChannel(address, true)
        appToast.success({
          key: `channel-stop-${address}`,
          message: t('messenger.channel.restored', { name }),
        })
      },
    })
  }
}
