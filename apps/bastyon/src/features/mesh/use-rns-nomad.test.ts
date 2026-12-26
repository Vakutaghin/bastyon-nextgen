import { it, expect, vi } from 'vitest'
import { reactive, effectScope, ref } from 'vue'
import { useRnsNomad } from './use-rns-nomad'
const h = vi.hoisted(() => ({
  download: vi.fn(),
  store: { transfer: null as unknown, nomadNodes: [] },
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('@/mesh/store/reticulum-store', () => ({
  useReticulumStore: () =>
    reactive({
      nomadNodes: ref([]),
      get transfer() {
        return h.store.transfer ?? {}
      },
      set transfer(v) {
        h.store.transfer = v
      },
    }),
}))
vi.mock('@/mesh/reticulum/rns-api', () => ({
  nomadRequest: async (_: string, op: string) =>
    op === 'download' ? h.download() : { content: 'new', binary: false },
}))
vi.mock('./use-mesh-page', () => ({
  useCopy: vi.fn(),
  useMeshErrorText: vi.fn(),
  useRnsPeerMeta: vi.fn(),
  useMeshOpenChat: () => ({}),
}))
vi.mock('@/services/toast/app-toast', () => ({ appToast: {} }))
it.each(['close', 'open', 'back'])('ignores a late page after %s', async (action) => {
  const scope = effectScope()
  const n = scope.run(useRnsNomad)!
  n.open({ node: 'one', path: 'a' })
  n.open({ node: 'two', path: 'b' })
  h.download.mockResolvedValueOnce({ kind: 'page', content: 'stale', binary: false })
  const pending = n.download('two', '/file/x')
  if (action === 'close') n.close()
  else if (action === 'back') n.back()
  else n.open({ node: 'next', path: 'c' })
  const current = n.current.value
  h.store.transfer = { received: 1, total: 2 }
  await pending
  expect(n.current.value).toEqual(current)
  expect(h.store.transfer).toEqual({ received: 1, total: 2 })
  scope.stop()
})
