import { defineStore, type Pinia } from 'pinia'
import { embedded } from '../runtime/context'

const mounted = new Set<{ $dispose(): void; $id: string }>()

export function defineMarketStore<Id extends string, Setup>(name: Id, setup: () => Setup) {
  const definition = defineStore(`barteron:${name}` as const, setup)
  return Object.assign(
    (pinia?: Pinia | null) => {
      const store = definition(pinia)
      if (embedded.fetch) mounted.add(store)
      return store
    },
    { $id: definition.$id }
  )
}

export function disposeMarketStores(pinia: Pinia) {
  for (const store of mounted) {
    store.$dispose()
    delete pinia.state.value[store.$id]
  }
  mounted.clear()
}
