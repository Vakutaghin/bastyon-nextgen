import { computed, ref, onMounted, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { isValidAddress } from '@/blockchain/core/addresses/address-validator'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { appToast } from '@/services/toast/app-toast'
import { userErrorText } from '@/helpers/common/user-error'
import { getAddressFromMatrixId } from '@/features/messenger/helpers'
import { matrixService } from '@/features/messenger/services/matrix-service'
import { useBlockUser } from './use-block-user'

export function useChatBlockDialog(roomId: Ref<string>, removeDialog: (roomId: string) => void) {
  const { t } = useI18n()
  const auth = useAuthStore()
  const relations = useUserRelationsStore()
  const { isBlocked: chatBlocked, setChatBlocked, refresh, partnerId } = useBlockUser(roomId)
  const target = ref('')
  onMounted(() => {
    target.value = partnerId() ?? ''
  })
  const open = ref(false)
  const saving = ref(false)
  const remove = ref(false)
  const scope = ref('chat')
  const address = computed(() => {
    // A federated homeserver can use the same localpart for an unrelated person.
    const me: string | null = matrixService.getClient()?.getUserId() ?? null
    const server = me?.slice(me.indexOf(':'))
    if (!target.value || !server || target.value.slice(target.value.indexOf(':')) !== server)
      return null
    const decoded = getAddressFromMatrixId(target.value)
    return decoded &&
      auth.getUserAddress &&
      decoded !== auth.getUserAddress &&
      isValidAddress(decoded)
      ? decoded
      : null
  })
  const accountBlocked = computed(() => !!address.value && relations.isBlocked(address.value))
  const blocked = computed(() => chatBlocked.value || accountBlocked.value)
  const label = computed(() => t(blocked.value ? 'messenger.unblockUser' : 'messenger.blockUser'))
  const undo = computed(() =>
    scope.value === 'account' ? accountBlocked.value : chatBlocked.value
  )
  const pending = computed(() => {
    if (!address.value) return false
    if (scope.value === 'account') return relations.isLoading || relations.isPending(address.value)
    return accountBlocked.value || (chatBlocked.value && relations.isLoading)
  })

  watch(
    () => auth.getUserAddress,
    () => {
      open.value = false
    }
  )

  function show() {
    if (saving.value) return
    refresh()
    target.value = partnerId() ?? ''
    if (!target.value) {
      appToast.error({ message: t('commentsMsg.blockError') })
      return
    }
    if (address.value) void relations.init()
    scope.value = accountBlocked.value ? 'account' : 'chat'
    remove.value = false
    open.value = true
  }

  async function apply() {
    if (
      !open.value ||
      saving.value ||
      pending.value ||
      !target.value ||
      partnerId() !== target.value
    )
      return
    const wantBlock = !undo.value
    const chainAddress = scope.value === 'account' ? address.value : null
    if (scope.value === 'account' && !chainAddress) return
    const cleanRoom = wantBlock && remove.value
    const confirmedPeer = target.value
    const room = roomId.value
    const client = matrixService.getClient()
    const me = auth.getUserAddress
    saving.value = true
    try {
      // Keep the chat muted if the chain rejects an unblock. A broader block can
      // be retried after a chain error without toggling the Matrix ignore back off.
      if (chainAddress && !wantBlock) await relations.unblock(chainAddress)
      if (client !== matrixService.getClient() || me !== auth.getUserAddress) return
      if (partnerId() !== confirmedPeer || !(await setChatBlocked(wantBlock))) {
        if (chainAddress && !wantBlock) scope.value = 'chat'
        appToast.error({
          message: t(wantBlock ? 'commentsMsg.blockError' : 'commentsMsg.unblockError'),
        })
        return
      }
      if (client !== matrixService.getClient() || me !== auth.getUserAddress) return
      if (chainAddress && wantBlock) await relations.block(chainAddress)
      open.value = false
      if (cleanRoom && client === matrixService.getClient() && me === auth.getUserAddress)
        removeDialog(room)
    } catch (e) {
      appToast.error({
        description:
          chainAddress && wantBlock && chatBlocked.value
            ? t('messenger.chatBlockApplied')
            : undefined,
        message: userErrorText(
          e,
          t(wantBlock ? 'commentsMsg.blockError' : 'commentsMsg.unblockError')
        ),
      })
    } finally {
      saving.value = false
    }
  }

  return {
    target,
    open,
    saving,
    remove,
    scope,
    address,
    accountBlocked,
    blocked,
    label,
    undo,
    pending,
    show,
    apply,
  }
}
