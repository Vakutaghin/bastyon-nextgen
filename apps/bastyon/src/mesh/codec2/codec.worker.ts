import { convert } from './library'
import type { Rate } from './frames'

self.onmessage = async ({ data }: MessageEvent<{ rate: Rate; input: Int16Array | Uint8Array }>) => {
  try {
    // Packaged, replaceable library. No imports or external service.
    const response = await fetch('/codec2/codec2.wasm', { redirect: 'error' })
    if (!response.ok) throw Error()
    const output = convert(
      await WebAssembly.compile(await response.arrayBuffer()),
      data.rate,
      data.input
    )
    self.postMessage(output)
  } catch {
    self.postMessage(null)
  }
}
