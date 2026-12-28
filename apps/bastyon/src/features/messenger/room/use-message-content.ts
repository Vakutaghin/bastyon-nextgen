import { computed } from 'vue'
import { shortenHash } from '@/features/explorer/format-explorer'
import { parseTransactionLink } from '@/helpers/common/deep-link'
import { useI18n } from 'vue-i18n'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { ENCRYPTED_MESSAGE_PLACEHOLDER } from '../store/consts'
import { isMeshTransport, type Message } from '../types'
import { chatUserName } from '../helpers'
import { useMessengerStore } from '../store'
import { supportReportPreview } from '../lib/support-report-preview'
import { plainMentions } from '../lib/mentions'
import { formatMessageSegments, messageLinkPreview } from './message-links'

export function useMessageContent(props: { message: Message }) {
  const { t } = useI18n()
  const store = useMessengerStore()
  const isMesh = computed(() => isMeshTransport(props.message.transport))
  const segments = computed(() => formatMessageSegments(props.message.text || ''))
  const prefs = useAppPreferencesStore()
  const previewItems = computed(() => {
    if (!prefs.linkPreviews || props.message.deleted || (props.message.type ?? 'text') !== 'text')
      return []
    const urls = new Set(segments.value.flatMap((seg) => (seg.kind === 'link' ? [seg.url] : [])))
    const allowExternal = !props.message.encrypted && !isMesh.value
    return [...urls]
      .map((url) => {
        const preview = messageLinkPreview(url, allowExternal)
        if (preview?.kind === 'transaction' && ['sending', 'failed'].includes(props.message.status))
          return { url, preview: { ...preview, automatic: false } }
        return { url, preview }
      })
      .filter((item, index) => index === 0 || item.preview)
  })

  const messageSegments = computed(() => {
    // A standalone receipt already has a link in its card. Preserve the original
    // href for copying, including when cards are disabled or links are mixed.
    if (
      previewItems.value[0]?.preview?.kind === 'transaction' &&
      props.message.text.trim() === previewItems.value[0].url
    )
      return []
    return segments.value.map((seg) => {
      if (seg.kind !== 'link') return seg
      const id = parseTransactionLink(seg.url)
      return { ...seg, label: id ? t('explorerPage.txTitle') + ' ' + shortenHash(id) : seg.url }
    })
  })

  /** Превью цитируемого сообщения (на которое отвечает текущее). Резолвится по
   *  загруженным сообщениям диалога; если оригинал не в списке — общий плейсхолдер. */
  const undecryptable = computed<boolean>(
    () => props.message.text === ENCRYPTED_MESSAGE_PLACEHOLDER
  )

  /** `deleted` — исходное удалено: переходить не к чему. */
  const repliedPreview = computed<{ name: string; text: string; deleted?: boolean } | null>(() => {
    const rid = props.message.replyTo?.id
    if (!rid) return null
    const chatId = props.message.chatId
    if (isMesh.value && chatId) {
      // Mesh-переписка лежит в своём сторе, не среди сообщений Matrix.
      const rec = useMeshChatStore().messages[chatId]?.find(
        (m) => m.id === rid.replace(/#\d+$/, '')
      )
      if (!rec) return { name: '', text: t('messenger.reply') }
      const name = rec.mine
        ? store.currentUser.name || t('messenger.you')
        : rec.senderName || t('mesh.chat.unknownSender')
      return {
        name,
        text: (rec.text || rec.attachments?.[0]?.name || t('messenger.reply')).slice(0, 80),
      }
    }
    const list = chatId ? store.messages[chatId] : null
    const ref = list?.find((m) => m.id === rid)
    if (!ref) return { name: '', text: t('messenger.reply') }
    const isRefMine = ref.senderId === 'me' || ref.senderId === store.currentUser.id
    // Имя в цитате — по кэшу профилей, а не то, что запомнилось при разборе
    // сообщения: тогда профиль мог быть ещё не загружен, и там лежал Matrix-id.
    const name = isRefMine
      ? store.currentUser.name || t('messenger.you')
      : chatUserName(ref.senderId, store.userProfiles, ref.senderName)
    if (ref.deleted) return { name, text: t('messenger.history.deletedPreview'), deleted: true }
    if (ref.text === ENCRYPTED_MESSAGE_PLACEHOLDER) {
      return { name, text: t('messenger.history.undecryptable') }
    }
    const text =
      ref.type && ref.type !== 'text'
        ? `[${ref.type}]`
        : (supportReportPreview(ref.text || '') ??
          plainMentions(ref.text || '', (address) => store.userProfiles[address]?.name).slice(
            0,
            80
          ))
    return { name, text }
  })

  return { messageSegments, previewItems, repliedPreview, undecryptable }
}
