import { useQueryClient } from '@tanstack/vue-query'
import { ref } from 'vue'
import { useMarketI18n as useI18n } from '../i18n'
import { keys, useBarteron } from '../api/queries'
import { isBanned, loadBanList } from '../config/ban'
import type { DeliveryPick } from '../models/delivery'
import { useSessionStore } from '../stores/session'
import { useUiStore } from '../stores/ui'
import { useDialogNotifier } from './notify'
import { dismiss as dismissToast, showToast } from '../ui/toast'

/** Link to an offer that opens Barteron inside Bastyon (old `sdk.appLink`). */
export function offerLink(applink: (path: string) => string, hash: string): string {
  return applink(`barter/${hash}`)
}

type Translate = (key: string) => string

/**
 * «Предложить обмен»: my offer, then theirs, then the phrase — the order the
 * old app sent (components/barter/item/index.js:855, 930-931).
 */
export function exchangeMessages(
  applink: (path: string) => string,
  mine: string,
  theirs: string,
  t: Translate
): string[] {
  return [offerLink(applink, mine), offerLink(applink, theirs), t('chatMessage.exchangeProposed')]
}

/** «Купить»: the offer, then how the buyer wants to get it (index.js:852-927). */
export function purchaseMessages(
  applink: (path: string) => string,
  offer: string,
  pick: DeliveryPick | null,
  t: Translate
): string[] {
  const messages = [offerLink(applink, offer)]
  if (pick?.way === 'selfPickup') messages.push(t('chatMessage.selfPickup'))
  else if (pick?.way === 'directDelivery') messages.push(t('chatMessage.directDelivery'))
  else if (pick?.way === 'pickupPoint') {
    messages.push(offerLink(applink, pick.id), t('chatMessage.pickupPoint'))
  }
  return messages
}

export interface ChatRequest {
  /** Room name; the old app named exchange rooms after the offer. */
  name?: string
  context?: string
  members: string[]
  messages: string[]
  /**
   * `false` — no Telegram/VK notice: the deal page sends into a chat that
   * already exists (old `sendSafeDealMessage`, `disableNotifications`).
   */
  notify?: boolean
}

/**
 * Request chat access, prepare the DM and send before opening the conversation.
 * Then the other members hear of the new dialog in Telegram and VK, if they
 * connected the bots (`useDialogNotifier`), as the old app did.
 */
export function useChat() {
  const session = useSessionStore()
  const { t } = useI18n()
  const opening = ref(false)
  const notify = useDialogNotifier()
  const ui = useUiStore()
  const client = useQueryClient()
  const barteron = useBarteron()

  /**
   * A new account the node does not know yet cannot write to anyone: say so
   * (s8-system «Аккаунт активируется») instead of a chat that fails. When the
   * node does not answer, the chat is tried anyway.
   */
  async function activating(): Promise<boolean> {
    const me = session.address
    if (!me || !barteron.value) return false
    try {
      const profile = await client.fetchQuery({
        queryKey: keys.profile(me),
        queryFn: async () => (await barteron.value!.profile(me)) ?? null,
        staleTime: 10 * 60_000,
      })
      return !profile?.name
    } catch {
      return false
    }
  }

  async function open(request: ChatRequest): Promise<boolean> {
    const sdk = session.sdk
    if (!sdk || opening.value) return false
    if (!session.directChats || (request.members.length > 1 && !session.groupChats)) {
      showToast(t(!session.directChats ? 'native.chat' : 'native.group'), { kind: 'error' })
      return false
    }
    // Busy from the first press: the checks below may ask the node, and a
    // second press meanwhile would send the messages twice.
    opening.value = true
    let toast: number | null = null
    try {
      if (!(await session.ensureSignedIn())) return false
      const owner = session.address
      const current = () => owner && owner === session.address && sdk === session.sdk
      // A banned user's rooms never opened in the old app either. The list may
      // not have come yet: nothing else has asked the node on this page.
      await loadBanList()
      if (!current()) return false
      if (isBanned(session.address)) {
        showToast(t('system.restricted'), { kind: 'error' })
        return false
      }
      if (await activating()) {
        ui.openDialog('activation')
        return false
      }
      toast = showToast(t('chat.opening'), { kind: 'progress' })
      const granted = await sdk.permissions.check({ permission: 'chat' }).catch(() => false)
      if (!granted) {
        // Both hosts reject when the user says no: the check below tells.
        await sdk.permissions.request(['chat']).catch(() => undefined)
        if (!(await sdk.permissions.check({ permission: 'chat' }).catch(() => false))) {
          ui.openPermissions(['chat'])
          return false
        }
      }
      if (!current()) return false
      const prepare = (reinvite = false) =>
        sdk.chat.getOrCreateRoom({
          users: request.members,
          parameters: {
            ...((session.mode === 'embedded' || session.mode === 'standalone') &&
            request.context &&
            request.members.length === 2
              ? { context: request.context }
              : {}),
            ...(request.name ? { name: request.name } : {}),
            ...(reinvite ? { reinvite: true } : {}),
          },
        })
      const room = (await prepare().catch(async (error) => {
        if ((error instanceof Error ? error.message : error) !== 'chat_reinvite' || !current())
          throw error
        if (!(await ui.confirmInvite()) || !current()) throw new Error('cancel')
        return prepare(true)
      })) as { roomid?: string } | null
      if (!current()) return false
      const roomid = room?.roomid
      if (!roomid) throw new Error('chat:noroom')
      if (request.messages.length) {
        // NextGen sends body as one encrypted event. Legacy Bastyon reads messages.
        // Send before navigation, which can unmount the mini-app.
        await sdk.chat.send({
          roomid,
          content: { body: request.messages.join('\n'), messages: request.messages, images: [] },
        })
        // A failed navigation after delivery must not invite another send.
        if (!current()) return true
        try {
          await sdk.chat.openRoom(roomid)
        } catch {
          showToast(t('native.sent'))
        }
      } else await sdk.chat.openRoom(roomid)
      if (current() && request.notify !== false && !session.standalone) {
        try {
          notify(request.members)
        } catch {
          /* Matrix already accepted the message. */
        }
      }
      return true
    } catch (error) {
      if (error instanceof Error && error.message === 'cancel') return false
      const unsupported = error instanceof Error ? error.message : String(error)
      showToast(
        t(
          unsupported.includes('chat_group_rooms_not_supported')
            ? 'native.group'
            : unsupported === 'recipient_keys_missing'
              ? 'chat.keys'
              : unsupported === 'chat_keys_changed'
                ? 'chat.changed'
                : 'chat.failed'
        ),
        { kind: 'error' }
      )
      return false
    } finally {
      if (toast !== null) dismissToast(toast)
      opening.value = false
    }
  }

  return { open, opening }
}
