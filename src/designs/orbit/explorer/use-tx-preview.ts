import { inject, provide, watch, onBeforeUnmount, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { useChainInfoStore, type ChainInfoTarget } from '@/stores/chain-info-store'
import {
  CHAIN_LINK_KEY,
  chainTargetForRoute,
  explorerRouteFor,
} from '@/features/explorer/cards/chain-link'

export function provideTxPreview(owner: Ref<string | null | undefined>) {
  const store = useChainInfoStore()
  const route = useRoute()
  watch(owner, () => store.close())
  watch(
    () => route.fullPath,
    () => {
      if (store.isOpen) store.leave()
    }
  )
  onBeforeUnmount(() => store.close())
  return store
}
export function provideNestedLinks() {
  const store = useChainInfoStore()
  provide(CHAIN_LINK_KEY, (target) => store.push(target))
}
export function usePreviewLink() {
  const push = inject(CHAIN_LINK_KEY, null)
  const store = useChainInfoStore()
  function open(event: MouseEvent, target: ChainInfoTarget, leave?: () => void) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return
    event.preventDefault()
    store.open(target, { onLeave: leave })
  }
  function nested(
    event: MouseEvent,
    to: Parameters<typeof chainTargetForRoute>[0],
    navigate: (e?: MouseEvent) => unknown
  ) {
    const target = chainTargetForRoute(to)
    if (
      !push ||
      !target ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    )
      return navigate(event)
    event.preventDefault()
    push(target)
  }
  return { open, nested, explorerRouteFor }
}
