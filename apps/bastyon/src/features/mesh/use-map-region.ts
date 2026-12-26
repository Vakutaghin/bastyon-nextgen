import { ref, shallowRef, onScopeDispose } from 'vue'
import { MAX_BYTES, type Region } from '@/mesh/map/archive'
import { install, restore } from '@/mesh/map/install'
import { removeRegion } from '@/mesh/map/storage'
import demo from '@/mesh/map/world.pmtiles?url&inline'
import checksum from '@/mesh/map/world.sha256?raw'

export function useMapRegion(owner: string) {
  const region = shallowRef<Region>()
  const failed = ref(false),
    busy = ref(false),
    stored = ref(false),
    digest = ref('')
  const file = shallowRef<File>()
  let current: AbortController | undefined
  async function run(operation: (signal: AbortSignal) => Promise<Region | undefined>) {
    if (current) return
    const controller = new AbortController()
    current = controller
    busy.value = true
    failed.value = false
    try {
      const loaded = await operation(controller.signal)
      region.value = loaded
      stored.value = !!loaded
    } catch {
      if (!controller.signal.aborted) failed.value = true
    } finally {
      current = undefined
      busy.value = false
    }
  }
  void run(async (signal) => {
    try {
      return await restore(owner, signal)
    } catch (e) {
      stored.value = true
      throw e
    }
  })
  function cancel() {
    current?.abort()
  }
  onScopeDispose(cancel)
  function testRegion() {
    return run((signal) =>
      install(
        owner,
        Uint8Array.from(atob(demo.split(',')[1]!), (c) => c.charCodeAt(0)).buffer,
        checksum.trim(),
        signal
      )
    )
  }
  function choose(event: Event) {
    const input = event.target as HTMLInputElement
    file.value = input.files?.[0]
    digest.value = ''
  }
  function importFile() {
    const source = file.value,
      expected = digest.value.trim()
    return run(async (signal) => {
      if (!source || source.size > MAX_BYTES) throw new Error('Invalid size')
      return install(owner, await source.arrayBuffer(), expected, signal)
    })
  }
  function remove() {
    return run(async () => {
      await removeRegion(owner)
      return undefined
    })
  }
  return {
    region,
    failed,
    busy,
    stored,
    digest,
    file,
    cancel,
    testRegion,
    choose,
    importFile,
    remove,
  }
}
