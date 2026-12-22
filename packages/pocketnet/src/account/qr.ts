import jsQR from 'jsqr'

/**
 * Декодирует QR-код из сырых пиксельных данных (RGBA).
 * Чистая функция-обёртка над jsQR — тестируема без DOM/canvas.
 *
 * @param data - Пиксели изображения в формате RGBA (Uint8ClampedArray)
 * @param width - Ширина изображения в пикселях
 * @param height - Высота изображения в пикселях
 * @returns Декодированный текст или null, если QR-код не найден
 */
export function decodeQRFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): string | null {
  if (!data || width <= 0 || height <= 0) return null
  const result = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })
  return result?.data ?? null
}
