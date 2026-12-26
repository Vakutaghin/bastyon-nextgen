import { toBase64 } from '../bytes'
import { openRegion } from './archive'
import { replaceRegion, readRegion } from './storage'
// Keep local PNGs usable when WebKit refuses Blob reads in offline mode.
export async function decodeTile(tile: Uint8Array<ArrayBuffer>) {
  try {
    return await createImageBitmap(new Blob([tile], { type: 'image/png' }))
  } catch (error) {
    if (
      !(error instanceof DOMException) ||
      !['NotReadableError', 'InvalidStateError'].includes(error.name)
    )
      throw error
    const image = new Image()
    image.src = 'data:image/png;base64,' + toBase64(tile)
    await image.decode()
    return createImageBitmap(image)
  }
}
export async function install(
  owner: string,
  data: ArrayBuffer,
  digest: string,
  signal: AbortSignal,
  decode: (tile: Uint8Array<ArrayBuffer>) => Promise<void> = async (tile) =>
    (await decodeTile(tile)).close()
) {
  const region = await openRegion(data, digest, signal)
  await region.verifyImages(signal, decode)
  await replaceRegion({ owner, data, digest }, signal)
  return region
}
export async function restore(owner: string, signal: AbortSignal) {
  const saved = await readRegion(owner)
  if (saved) return openRegion(saved.data, saved.digest, signal)
}
