<template>
  <UiPortal v-if="link">
    <div :ref="setPanel">
      <Menu :items="[{ key: 'copy', label: t('messenger.copyLink') }]" @click="copyLink" />
    </div>
  </UiPortal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/b-components/app-toast'
import Menu from '@/components/menu'
import UiPortal from '@/components/ui-core/ui-portal.vue'
import { useElementRef } from '@/components/ui-core/trigger'
import { useFloatingPanel } from '@/components/ui-core/use-floating-panel'
import { copyText } from '@/helpers/common/clipboard'

const { t } = useI18n()
const link = shallowRef<HTMLAnchorElement | null>(null)
const { el: panel, setRef: setPanel } = useElementRef()
useFloatingPanel({
  open: computed(() => !!link.value),
  kind: 'dropdown',
  trigger: () => link.value,
  panel: () => panel.value,
  floating: () => ({ placement: 'top', offset: 4 }),
  onDismiss: close,
})

function close(): void {
  const selection = window.getSelection()
  if (link.value?.contains(selection?.anchorNode ?? null)) selection?.removeAllRanges()
  link.value = null
}

// Android WebView сообщает долгое нажатие через contextmenu, но своего
// меню ссылки у него нет. Обработчики плеера и режима выбора сообщений
// могут забрать событие раньше.
function onContextMenu(event: MouseEvent): void {
  if (event.defaultPrevented || !(event.target instanceof Element)) return
  const anchor = event.target.closest<HTMLAnchorElement>('a[href]')
  if (!anchor || anchor.isContentEditable) return
  event.preventDefault()
  link.value = anchor
  window.getSelection()?.selectAllChildren(anchor)
}

async function copyLink(): Promise<void> {
  const address = link.value?.getAttribute('href')
  if (!address) return close()
  const ok = await copyText(address)
  close()
  if (ok) appToast.success({ message: t('messenger.selection.copied') })
  else appToast.error({ message: t('messenger.selection.copyFailed') })
}

onMounted(() => document.addEventListener('contextmenu', onContextMenu))
onBeforeUnmount(() => {
  document.removeEventListener('contextmenu', onContextMenu)
  close()
})
</script>
