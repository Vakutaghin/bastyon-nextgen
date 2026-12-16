import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { bindingKey } from '@/mesh/store/meshtastic-trust'
import { appToast } from '@/services/toast/app-toast'

const display = (key: string) =>
  key
    .toUpperCase()
    .match(/.{1,8}/g)
    ?.join(' ')

export function useMeshKeyWarning(props: { id: string }) {
  const { t } = useI18n()
  const chat = useMeshChatStore()
  const busy = ref(false)
  const conflict = computed(() => {
    const d = chat.dialogs.find((item) => item.id === props.id)
    if (!d?.pendingPublicKey || !d.peerPublicKey) return null
    const signed = !!bindingKey(d)
    return {
      signed,
      id: d.id,
      candidate: d.pendingPublicKey,
      expected: display(d.peerPublicKey),
      received: display(d.pendingPublicKey),
      action: signed ? t('mesh.chat.restoreKey') : t('mesh.chat.acceptKey'),
    }
  })

  async function resolve(id: string, candidate: string, keepSaved = false) {
    if (busy.value) return
    busy.value = true
    try {
      if (!(await chat.resolveKey(id, candidate, keepSaved))) {
        appToast.error({ message: t('mesh.chat.keyFailed') })
      }
    } finally {
      busy.value = false
    }
  }
  return { busy, conflict, resolve, t }
}
