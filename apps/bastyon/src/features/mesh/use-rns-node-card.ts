/** Свой узел Reticulum: запуск, адрес LXMF для собеседников, имя в announce. */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useTorStore } from '@/stores/tor-store'
import { useCopy, useMeshAction, useMeshErrorText } from './use-mesh-page'

export function useRnsNodeCard() {
  const { t } = useI18n()
  const rns = useReticulumStore()
  const { status, address, config, interfaces, error } = storeToRefs(rns)
  const act = useMeshAction()
  const copy = useCopy()
  const errorLabel = useMeshErrorText()
  const tor = computed(() => useTorStore().wantsTor)

  const errorText = computed(() => errorLabel(error.value))

  const interfacesText = computed(() => {
    if (interfaces.value.length === 0) return t('mesh.rns.node.noInterfaces')
    const online = interfaces.value.filter((i) => i.online).length
    return t('mesh.rns.node.interfacesValue', { online, total: interfaces.value.length })
  })

  async function start(): Promise<void> {
    await rns.start()
  }

  const name = ref(config.value.displayName)
  watch(
    () => config.value.displayName,
    (v) => {
      name.value = v
    }
  )
  const nameChanged = computed(() => {
    const v = name.value.trim()
    return v.length > 0 && v !== config.value.displayName
  })

  async function saveName(): Promise<void> {
    if (!nameChanged.value) return
    await act(() => rns.updateConfig({ displayName: name.value.trim() }), t('mesh.device.renamed'))
  }

  async function announce(): Promise<void> {
    await act(() => rns.announce(), t('mesh.device.advertSent'))
  }

  const autostart = computed({
    get: () => config.value.autostart,
    set: (v: boolean) => void rns.updateConfig({ autostart: v }),
  })
  return {
    t,
    rns,
    status,
    address,
    copy,
    tor,
    errorText,
    interfacesText,
    start,
    name,
    nameChanged,
    saveName,
    announce,
    autostart,
  }
}
