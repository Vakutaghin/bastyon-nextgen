// Файл в чат через IPFS (только десктоп): без лимита чата в 25 МБ. Файл
// публикуется с этого компьютера в «Мои файлы», в чат уходит ссылка на него —
// у нашего клиента она рисуется карточкой, у остальных остаётся ссылкой.
// Всегда приватно: ключ едет в самом сообщении, в зашифрованном чате его видят
// только участники; шифр кусками (v2), так что размер не ограничен. Получатели
// качают файл у этого компьютера или у тех, кто раздаёт его дальше.
import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { ref, type Ref } from 'vue'
import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'
import { useAuthStore } from '@/blockchain'
import { buildShareLink } from '@/helpers/ipfs/ipfs-viewer'
import { useIpfsStore } from '@/stores/ipfs-store'

export function useIpfsSend(
  send: (text: string) => void,
  error: (opts: { title: string; content: string }) => void,
  active: () => boolean = () => true
): {
  available: boolean
  sending: Ref<boolean>
  sendViaIpfs: () => Promise<void>
} {
  const ipfs = useIpfsStore()
  const auth = useAuthStore()
  const sending = ref(false)
  preventReloadWhile(() => sending.value)

  function showError(): void {
    if (ipfs.message)
      error({
        title: t('messenger.ipfsSendFailed'),
        content: t('common.technicalDetails', { message: ipfs.message }),
      })
  }

  async function sendViaIpfs(): Promise<void> {
    // Под Tor IPFS запрещён целиком: Kubo не торифицирован, раздача светила бы IP.
    if (ipfs.torActive) {
      ipfs.showTorBlocked()
      return
    }
    if (sending.value || !active()) return
    const address = auth.address
    const epoch = auth.accountEpoch
    const valid = () =>
      active() && !ipfs.torActive && address === auth.address && epoch === auth.accountEpoch
    sending.value = true
    try {
      ipfs.message = null
      const picked = await ipfs.pickFiles()
      if (!picked.length) {
        showError()
        return
      }
      const hide = appToast.loading(t('messenger.ipfsPublishing'))
      try {
        // По сообщению на файл: у каждого своя карточка и свой ключ.
        for (const file of picked) {
          if (!valid()) return
          const shared = await ipfs.publish(address ?? '', file, 'private')
          if (!valid()) return
          if (!shared) {
            showError()
            break
          }
          send(buildShareLink(shared))
        }
      } finally {
        hide()
      }
    } finally {
      sending.value = false
    }
  }

  return { available: ipfs.available, sending, sendViaIpfs }
}
