import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDateTimeNumeric } from '@/helpers/common/date-formatter'
import { logger } from '@/services/logger'
import { chatUserName, getAddressFromMatrixId } from '@/features/messenger/helpers'
import { syncErrorReason } from '@nextgen/messenger/sync-error'
import { isInviteGone } from '@/features/messenger/lib/invite-error'
import { useMessengerStore } from '@/features/messenger/store'
import type { Dialog } from '@/features/messenger/types'
export function useChatInvite(props: {
  chatId: string
  dialog?: Dialog | null
  inviterId: string
}) {
  const { t } = useI18n()
  const store = useMessengerStore()
  const log = logger.scope('[ChatInvite]')

  type InviteState = 'idle' | 'accepting' | 'failed' | 'gone'
  const state = ref<InviteState>('idle')
  const declining = ref(false)
  const invitedAt = computed(() => {
    const time = props.dialog?.createdAt
    return time ? formatDateTimeNumeric(time) : ''
  })
  watch(
    () => props.chatId,
    () => {
      state.value = 'idle'
      declining.value = false
    }
  )

  // В группе пригласивший — не собеседник из списка: его профиль может быть не загружен.
  watch(
    () => props.inviterId,
    (id) => {
      const address = id ? getAddressFromMatrixId(id) : null
      if (address && !store.userProfiles[address]) void store.fetchProfiles([address])
    },
    { immediate: true }
  )

  const inviterName = computed<string>(() => {
    const known = props.dialog?.group ? undefined : props.dialog?.partner.name
    // Отправитель приглашения неизвестен — список подставляет id комнаты, а не человека.
    const id = props.inviterId.startsWith('@') ? props.inviterId : ''
    return id ? chatUserName(id, store.userProfiles, known) : known || ''
  })

  const title = computed<string>(() => {
    const name = inviterName.value
    const group = props.dialog?.group ? props.dialog.partner.name : ''
    if (group) {
      return name
        ? t('messenger.invite.titleGroup', { name, group })
        : t('messenger.invite.titleGroupNoInviter', { group })
    }
    return name ? t('messenger.invite.title', { name }) : t('messenger.invite.titleNoInviter')
  })

  async function accept(): Promise<void> {
    if (state.value === 'accepting' || declining.value) return
    const chatId = props.chatId
    state.value = 'accepting'
    try {
      // Окно закроется само: история загрузится, как только синк принесёт вступление.
      await store.acceptInvite(chatId)
    } catch (e) {
      if (props.chatId !== chatId) return
      log.warn('Приглашение не принято:', syncErrorReason(e).detail)
      state.value = isInviteGone(e) ? 'gone' : 'failed'
    }
  }

  async function decline(): Promise<void> {
    if (state.value === 'accepting' || declining.value) return
    const chatId = props.chatId
    if (state.value === 'failed') state.value = 'idle'
    declining.value = true
    try {
      await store.declineInvite(chatId)
    } finally {
      if (props.chatId === chatId) declining.value = false
    }
  }
  return { state, declining, invitedAt, inviterName, title, accept, decline }
}
