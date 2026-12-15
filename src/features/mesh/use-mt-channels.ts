/** Каналы радио Meshtastic: основной и до семи дополнительных. */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { dialogs } from '@/services/dialogs'
import { appToast } from '@/services/toast/app-toast'
import { utf8Length } from '@/mesh/bytes'
import { randomPsk } from '@/mesh/meshtastic/channels'
import { MAX_CHANNEL_NAME_BYTES } from '@/mesh/meshtastic/constants'
import type { MtSessionChannel } from '@/mesh/meshtastic/session'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import { useCopy, useMeshAction, useMeshOpenChat } from './use-mesh-page'

export function useMtChannels() {
  const { t } = useI18n()
  const connection = useMeshtasticConnectionStore()
  const { channels } = storeToRefs(connection)
  const act = useMeshAction()
  const copy = useCopy()
  const { openMtChannel } = useMeshOpenChat()

  function kindText(c: MtSessionChannel): string {
    if (c.unencrypted) return t('mesh.mt.channels.kind.unencrypted')
    return t(`mesh.mt.channels.kind.${c.kind}`)
  }

  async function share(c: MtSessionChannel): Promise<void> {
    const url = connection.channelUrl(c.index)
    if (url) await copy(url, t('mesh.mt.channels.linkCopied'))
  }

  const name = ref('')
  // Имя канала на радио — до 11 байт, без пробелов по краям.
  const nameValid = computed(() => {
    const n = name.value.trim()
    return n.length > 0 && utf8Length(n) <= MAX_CHANNEL_NAME_BYTES
  })

  async function create(): Promise<void> {
    if (!nameValid.value) return
    const ok = await act(
      () => connection.addChannel(name.value.trim(), randomPsk()),
      t('mesh.mt.channels.created')
    )
    if (ok) name.value = ''
  }

  const link = ref('')
  const linkValid = computed(() => /meshtastic\.org\/e\/.*#/i.test(link.value.trim()))

  async function addFromLink(): Promise<void> {
    if (!linkValid.value) return
    let added = 0
    const ok = await act(async () => {
      added = await connection.addChannelsFromUrl(link.value.trim())
    })
    if (!ok) return
    link.value = ''
    if (added > 0)
      appToast.success({ message: t('mesh.mt.channels.linkAdded', { n: added }, added) })
    else appToast.info({ message: t('mesh.mt.channels.linkNothing') })
  }

  function confirmRemove(c: MtSessionChannel): void {
    dialogs.confirm({
      title: t('mesh.channels.removeConfirm', { name: c.name }),
      content: t('mesh.channels.removeHint'),
      okText: t('mesh.channels.remove'),
      danger: true,
      cancelText: t('messenger.cancel'),
      centered: true,
      onOk: () => act(() => connection.removeChannel(c.index)),
    })
  }
  return {
    t,
    channels,
    openMtChannel,
    kindText,
    share,
    name,
    nameValid,
    create,
    link,
    linkValid,
    addFromLink,
    confirmRemove,
  }
}
