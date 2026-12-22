import { computed, h, ref, useTemplateRef, watchPostEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MenuItem } from '@/components/menu'
import {
  ClockCircleOutlined,
  DownloadOutlined,
  SafetyOutlined,
  StopOutlined,
} from '@/components/icons'
import { useAudioCallStore } from '@/features/messenger/store/audio-call-store'
import type ChatBlockControl from './chat-block-control.vue'
import type ChatExport from './chat-export.vue'
import type AudioCallControl from '../audio-call/audio-call-control.vue'

export function useChatRoomTools(props: { roomId: string }) {
  const { t } = useI18n()
  const calls = useAudioCallStore()
  const phone = useTemplateRef<InstanceType<typeof AudioCallControl>>('phone')
  const archive = useTemplateRef<InstanceType<typeof ChatExport>>('archive')
  const block = useTemplateRef<InstanceType<typeof ChatBlockControl>>('block')
  const menuOpen = ref(false)
  const historyOpen = ref(false)
  const label = computed(() => t('a11y.chatActions'))
  watchPostEffect(() => {
    const shortcut = calls.shortcut
    if (shortcut?.room !== props.roomId || !phone.value) return
    calls.shortcut = undefined
    if (shortcut.target === calls.rowAction(props.roomId)) select(shortcut.target)
  })
  const items = computed<MenuItem[]>(() => {
    if (!menuOpen.value) return []
    const list: MenuItem[] = []
    const count = calls.history(props.roomId).length
    if (count)
      list.push({
        key: 'history',
        label: t('messenger.calls.history') + ' (' + count + ')',
        icon: h(ClockCircleOutlined),
      })
    if (calls.action(props.roomId))
      list.push({
        key: 'access',
        label: t('messenger.calls.access'),
        icon: h(SafetyOutlined),
      })
    list.push(
      { key: 'export', label: t('messenger.export.room'), icon: h(DownloadOutlined) },
      { type: 'divider' },
      {
        key: 'block',
        label: block.value?.label ?? t('messenger.blockSettings'),
        icon: h(StopOutlined),
        danger: !block.value?.blocked,
      }
    )
    return list
  })

  function select(key: string) {
    if (key === 'access') phone.value?.showAccess()
    if (key === 'history') historyOpen.value = true
    if (key === 'export') archive.value?.show()
    if (key === 'block') block.value?.show()
  }

  return { t, label, menuOpen, historyOpen, items, select }
}
