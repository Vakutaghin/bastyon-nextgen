import { useRouter } from 'vue-router'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { appToast } from '@/services/toast/app-toast'
import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { isMeshTransport, type Message } from '@/features/messenger/types'
import { getAddressFromMatrixId } from '@/features/messenger/helpers'
import { useMessengerStore } from '@/features/messenger/store'
export function useMeshActions(
  props: { message: Message },
  isMine: Ref<boolean>,
  isMesh: Ref<boolean>,
  displayName: Ref<string>
) {
  const { t } = useI18n()
  const store = useMessengerStore()
  const router = useRouter()
  /**
   * Адрес LXMF (`lxmf@<32 hex>`, как в ссылках NomadNet) в чужом сообщении:
   * написать по нему через Reticulum — когда узел есть в этой сборке.
   */
  const reticulum = useReticulumStore()

  /**
   * Запись связки с Reticulum в сообщении (зашифрованный JSON, use-mesh-share):
   * по ней приложение запоминает mesh-маршрут к собеседнику.
   */
  const meshBinding = computed<boolean>(() => {
    const raw = props.message.rawContent as Record<string, unknown> | undefined
    return !!raw && typeof raw.bastyonMesh === 'object' && raw.bastyonMesh !== null
  })

  /** Сообщение ушло или пришло через mesh-сеть, а показано в чате Bastyon: «Через …». */
  const viaMesh = computed<string | null>(() => {
    const transport = props.message.transport
    if (!isMeshTransport(transport) || props.message.chatId === store.activeChatId) return null
    return t('mesh.route.via', { net: t(`mesh.networks.${transport}`) })
  })

  /** Собеседник поделился адресом, а мы своим — ещё нет. */
  const canShareBack = computed<boolean>(() => {
    if (!meshBinding.value || isMine.value || !reticulum.available) return false
    const contact = getAddressFromMatrixId(props.message.senderId)
    return !!contact && !useMeshRoutesStore().hasShared(contact)
  })

  async function shareBack(): Promise<void> {
    if (reticulum.status !== 'running' || !reticulum.address) {
      appToast.info({ message: t('mesh.share.startNode') })
      void router.push({ path: '/mesh', query: { net: 'reticulum' } })
      return
    }
    const result = await store.shareMeshBinding(props.message.chatId)
    if (result === 'failed') appToast.error({ message: t('mesh.share.failed') })
  }

  const lxmfAddress = computed<string | null>(() => {
    if (isMine.value || !reticulum.available || (props.message.type ?? 'text') !== 'text') {
      return null
    }
    // Со связкой маршрут уже в этом чате — отдельный чат LXMF не нужен.
    if (meshBinding.value) return null
    const match = /\blxmf@([0-9a-f]{32})\b/i.exec(props.message.text || '')
    return match ? match[1]!.toLowerCase() : null
  })

  async function writeViaReticulum(): Promise<void> {
    const address = lxmfAddress.value
    if (!address) return
    if (reticulum.status !== 'running' || !reticulum.address) {
      appToast.info({ message: t('mesh.share.startNode') })
      void router.push({ path: '/mesh', query: { net: 'reticulum' } })
      return
    }
    const name = isMesh.value ? reticulum.peerName(address) : displayName.value
    const id = await useMeshChatStore().ensureLxmfDialog(reticulum.address, address, name)
    await store.openChat(id)
  }

  return { meshBinding, viaMesh, canShareBack, shareBack, lxmfAddress, writeViaReticulum }
}
