import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatShortDate } from '@/helpers/common/date-formatter'
import { isGroupDialog, type Dialog, type Message } from '@/features/messenger/types'
import { useMessengerStore } from '@/features/messenger/store'
import { chatUserName } from '@/features/messenger/helpers'
import { searchableText, snippetParts } from '@/features/messenger/lib/message-search'
/** Файл, фото, видео и голосовое находятся по имени — значок перед ним. */
const MEDIA_MARKS: Partial<Record<NonNullable<Message['type']>, string>> = {
  file: '📎',
  image: '🖼',
  video: '🎬',
  audio: '🎤',
}

export function useMessageHit(props: {
  dialog: Dialog
  message: Message
  tokens: readonly string[]
}) {
  const { t } = useI18n()
  const store = useMessengerStore()

  const when = computed<string>(() => formatShortDate(props.message.timestamp))

  const isMine = computed<boolean>(
    () => props.message.senderId === 'me' || props.message.senderId === store.currentUser.id
  )

  /** «Вы: » у своего; в группе — имя написавшего. В личном чате чужое — без подписи. */
  const sender = computed<string>(() => {
    if (isMine.value) return t('chat.youPrefix')
    if (!isGroupDialog(props.dialog)) return ''
    const name = chatUserName(props.message.senderId, store.userProfiles, props.message.senderName)
    return name ? `${name}: ` : ''
  })

  const mediaMark = computed<string>(() => MEDIA_MARKS[props.message.type ?? 'text'] ?? '')

  const parts = computed(() => snippetParts(searchableText(props.message), props.tokens))
  return { when, sender, mediaMark, parts }
}
