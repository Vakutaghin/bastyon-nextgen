import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { dialogs } from '@/services/dialogs'
import { appToast } from '@/services/toast/app-toast'
import { utf8Length } from '@/mesh/bytes'
import type { SessionChannel } from '@/mesh/meshcore/session'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshAction, useMeshOpenChat } from './use-mesh-page'

export function useMeshChannels() {
  const { t } = useI18n()
  const connection = useMeshConnectionStore()
  const { channels } = storeToRefs(connection)
  const act = useMeshAction()
  const { openChannel } = useMeshOpenChat()

  const hashtag = ref('')
  const privateName = ref('')
  const privateKey = ref('')

  // Имя канала на радио — до 31 байта.
  const hashtagValid = computed(() => {
    const bare = hashtag.value.trim().replace(/^#+/, '')
    return bare.length > 0 && !/\s/.test(bare) && utf8Length(`#${bare}`) <= 31
  })
  const privateValid = computed(() => {
    const name = privateName.value.trim()
    const key = privateKey.value.trim()
    return (
      name.length > 0 && utf8Length(name) <= 31 && (key === '' || /^[0-9a-fA-F]{32}$/.test(key))
    )
  })

  async function addHashtag(): Promise<void> {
    if (!hashtagValid.value) return
    const ok = await act(() => connection.addHashtagChannel(hashtag.value))
    if (ok) hashtag.value = ''
  }

  async function addPrivate(): Promise<void> {
    if (!privateValid.value) return
    const key = privateKey.value.trim()
    const ok = await act(
      () => connection.addPrivateChannel(privateName.value, key || undefined),
      key ? undefined : t('mesh.channels.privateCreated')
    )
    if (ok) {
      privateName.value = ''
      privateKey.value = ''
    }
  }

  async function copyKey(secret: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(secret)
      appToast.success({ message: t('mesh.channels.keyCopied') })
    } catch {
      appToast.error({ message: t('mesh.errors.generic', { code: 'clipboard' }) })
    }
  }

  function confirmRemove(c: SessionChannel): void {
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
    openChannel,
    hashtag,
    privateName,
    privateKey,
    hashtagValid,
    privateValid,
    addHashtag,
    addPrivate,
    copyKey,
    confirmRemove,
  }
}
