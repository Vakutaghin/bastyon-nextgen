import { decodeQRFromImageData } from '@nextgen/pocketnet/account/qr'

/** Decode a local image in memory. Never upload or navigate to QR contents. */
export async function readQr(file: File) {
  if (
    file.size > 10 * 1024 * 1024 ||
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
  )
    throw new Error('qrError')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const width = (canvas.width = Math.round(bitmap.width * scale))
    const height = (canvas.height = Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('qrError')
    ctx.drawImage(bitmap, 0, 0, width, height)
    const pixels = ctx.getImageData(0, 0, width, height)
    const result = decodeQRFromImageData(pixels.data, width, height)
    if (!result || result.length > 1024) throw new Error('qrError')
    return result
  } finally {
    bitmap.close()
  }
}
