import { type InjectionKey, type Ref, inject, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
type Panel = 'tor' | 'ipfs'
const key: InjectionKey<Ref<Panel | undefined>> = Symbol('network-controls')
export function provideNetworkControls() {
  const panel = ref<Panel>()
  const route = useRoute()
  watch(
    () => route.fullPath,
    () => (panel.value = undefined)
  )
  provide(key, panel)
  return panel
}
export function useNetworkControls() {
  return inject(key)!
}
