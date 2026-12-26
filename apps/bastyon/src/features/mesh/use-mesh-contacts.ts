import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { dialogs } from '@/services/dialogs'
import { formatTimeAgo } from '@/helpers/common/date-formatter'
import type { McContact } from '@/mesh/meshcore/codec'
import { hopCount } from '@/mesh/meshcore/codec'
import { ADV_TYPE } from '@/mesh/meshcore/constants'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshAction, useMeshOpenChat } from './use-mesh-page'

export function useMeshContacts() {
  const { t } = useI18n()
  const connection = useMeshConnectionStore()
  const { contacts, discovered, contactsFull, rooms } = storeToRefs(connection)
  const act = useMeshAction()
  const { writeTo, openRoom } = useMeshOpenChat()

  // Вход в комнату: пароль даёт её хозяин.
  const loginTarget = ref<McContact | null>(null)
  const password = ref('')
  const loggingIn = ref(false)

  function startLogin(c: McContact): void {
    loginTarget.value = c
    password.value = ''
  }

  async function login(): Promise<void> {
    const room = loginTarget.value
    if (!room || loggingIn.value) return
    loggingIn.value = true
    try {
      const ok = await act(
        () => connection.loginRoom(room.publicKey, password.value),
        t('mesh.contacts.loggedIn')
      )
      if (ok) {
        loginTarget.value = null
        await openRoom(room)
      }
    } finally {
      loggingIn.value = false
    }
  }

  const KIND_KEYS: Record<number, string> = {
    [ADV_TYPE.CHAT]: 'chat',
    [ADV_TYPE.REPEATER]: 'repeater',
    [ADV_TYPE.ROOM]: 'room',
    [ADV_TYPE.SENSOR]: 'sensor',
  }

  function kindText(type: number): string {
    return t(`mesh.contacts.kind.${KIND_KEYS[type] ?? 'other'}`)
  }

  /** Переписываться можно с собеседником и комнатой; репитер и датчик не отвечают. */
  function canWrite(c: McContact): boolean {
    return c.type === ADV_TYPE.CHAT || c.type === ADV_TYPE.ROOM
  }

  function describe(c: McContact): string {
    const hops = hopCount(c.outPathLen)
    const route =
      hops === null
        ? t('mesh.contacts.flood')
        : hops === 0
          ? t('mesh.contacts.direct')
          : t('mesh.contacts.hops', { n: hops }, hops)
    const parts = [kindText(c.type), route]
    // Когда радио последний раз слышало узел — по его собственным часам.
    if (c.lastMod > 0) parts.push(t('mesh.contacts.heard', { time: formatTimeAgo(c.lastMod) }))
    return parts.join(' · ')
  }

  function confirmRemove(c: McContact): void {
    dialogs.confirm({
      title: t('mesh.contacts.removeConfirm', { name: c.name || c.publicKey.slice(0, 8) }),
      content: t('mesh.contacts.removeHint'),
      okText: t('mesh.contacts.remove'),
      danger: true,
      cancelText: t('messenger.cancel'),
      centered: true,
      onOk: () => act(() => connection.removeContact(c.publicKey)),
    })
  }

  async function add(c: McContact): Promise<void> {
    dialogs.confirm({
      title: t('mesh.contacts.add') + ' - ' + c.name,
      content: t('mesh.mc.verify') + ' ' + c.publicKey.match(/.{1,8}/g)?.join(' '),
      okText: t('mesh.contacts.add'),
      cancelText: t('messenger.cancel'),
      centered: true,
      onOk: () => act(() => connection.addDiscovered(c)),
    })
  }
  return {
    ADV_TYPE,
    t,
    contacts,
    discovered,
    contactsFull,
    rooms,
    writeTo,
    openRoom,
    loginTarget,
    password,
    loggingIn,
    startLogin,
    login,
    kindText,
    canWrite,
    describe,
    confirmRemove,
    add,
  }
}
