import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatClock, formatTimeCompact } from '@/helpers/common/date-formatter'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerChannelsStore } from '@/features/messenger/store/messenger-channels-store'
import { channelChatId } from '@/features/messenger/lib/channels'
import { channelAuthor } from '@/features/messenger/lib/channel-author'
export function useChannelRow(props: { address: string }) {
  const { t } = useI18n()
  const store = useMessengerStore()
  const channels = useMessengerChannelsStore()
  const summary = computed(() => channels.summaries[props.address])
  const last = computed(() => summary.value?.last)
  const author = computed(() =>
    channelAuthor(props.address, store.userProfiles[props.address], summary.value)
  )
  const newCount = computed<number>(() => channels.newCount(props.address))
  const newTitle = computed<string>(() =>
    t('messenger.channel.newPosts', { n: newCount.value }, newCount.value)
  )
  const isActive = computed<boolean>(() => store.activeChatId === channelChatId(props.address))

  const kindLabel = computed<string>(() => {
    const kind = last.value?.kind
    return kind && kind !== 'text' ? t(`messenger.channel.kinds.${kind}`) : ''
  })

  /** Сегодня — часы, раньше — «3 дн.» или дата: посты в канале бывают и недельной давности. */
  const time = computed<string>(() => {
    const ms = last.value?.time ?? 0
    if (!ms) return ''
    const sameDay = new Date(ms).toDateString() === new Date().toDateString()
    return sameDay ? formatClock(ms) : formatTimeCompact(Math.floor(ms / 1000))
  })

  return { summary, last, author, newCount, newTitle, isActive, kindLabel, time }
}
