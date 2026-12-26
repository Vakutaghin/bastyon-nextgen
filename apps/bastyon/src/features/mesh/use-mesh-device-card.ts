import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { appToast } from '@/services/toast/app-toast'
import { utf8Length } from '@/mesh/bytes'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshAction } from './use-mesh-page'

export function useMeshDeviceCard() {
  const { t } = useI18n()
  const connection = useMeshConnectionStore()
  const { self, device, battery, label, target } = storeToRefs(connection)
  const act = useMeshAction()

  const transportText = computed<string>(() => {
    const kind = target.value?.transport
    if (kind === 'ble') return t('mesh.connect.bluetooth')
    if (kind === 'tcp') return t('mesh.connect.wifi')
    return t('mesh.connect.usb')
  })

  const name = ref(self.value?.name ?? '')
  watch(
    () => self.value?.name,
    (value) => {
      name.value = value ?? ''
    }
  )
  const nameChanged = computed(() => {
    const next = name.value.trim()
    // Имя узла — до 31 байта: так его хранит прошивка.
    return next.length > 0 && next !== self.value?.name && utf8Length(next) <= 31
  })

  async function saveName(): Promise<void> {
    if (!nameChanged.value) return
    await act(() => connection.rename(name.value.trim()), t('mesh.device.renamed'))
  }

  async function advert(flood: boolean): Promise<void> {
    await act(() => connection.sendAdvert(flood), t('mesh.device.advertSent'))
  }

  async function disconnect(): Promise<void> {
    await connection.disconnect()
  }

  async function copyKey(): Promise<void> {
    const key = self.value?.publicKey
    if (!key) return
    try {
      await navigator.clipboard.writeText(key)
      appToast.success({ message: t('mesh.device.keyCopied') })
    } catch {
      appToast.error({ message: t('mesh.errors.generic', { code: 'clipboard' }) })
    }
  }
  return {
    t,
    usedSlots: computed(() => connection.channels.length),
    self,
    device,
    battery,
    label,
    transportText,
    name,
    nameChanged,
    saveName,
    advert,
    disconnect,
    copyKey,
  }
}
