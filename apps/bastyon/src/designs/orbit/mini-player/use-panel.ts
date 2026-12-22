import { computed, watch, proxyRefs, nextTick, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMiniPlayer } from '@/features/media/use-mini-player'
import { useElementRef } from '@/services/layers/trigger'

export function usePanel() {
  const p = proxyRefs(useMiniPlayer())
  const { t } = useI18n()
  const { el, setRef } = useElementRef()
  const rows = useTemplateRef<HTMLElement>('rows')
  const more = computed(() => [
    ...(p.queue.source?.path ? [{ id: 'source', label: t('media.openPlaylist') }] : []),
    { id: 'close', label: t('media.close') },
  ])
  function choose(index: number) {
    p.jump(index)
    p.listOpen = false
  }
  function select(id: string) {
    if (id === 'source') p.openSource()
    if (id === 'close') p.close()
  }
  // Высота меняется при запросе Tor и увеличенном системном шрифте.
  watch(el, (node, _, cleanup) => {
    if (!node) return
    const root = document.documentElement.style
    const size = () =>
      root.setProperty(
        '--orbit-player-space',
        (node.offsetHeight ? node.offsetHeight + 16 : 0) + 'px'
      )
    const observer = new ResizeObserver(size)
    observer.observe(node)
    size()
    cleanup(() => {
      observer.disconnect()
      root.removeProperty('--orbit-player-space')
    })
  })
  watch(
    () => [p.listOpen, p.queue.position, p.queue.shuffle],
    async () => {
      if (!p.listOpen) return
      await nextTick()
      rows.value?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
    }
  )
  return { p, setRef, more, select, choose }
}
