// Web Crypto on Chrome 89 and Safari 15 has getRandomValues but no randomUUID.
export {}
const webCrypto = globalThis.crypto as Partial<Crypto> | undefined
if (
  webCrypto &&
  typeof webCrypto.getRandomValues === 'function' &&
  typeof webCrypto.randomUUID !== 'function'
) {
  const getRandomValues = webCrypto.getRandomValues.bind(webCrypto)
  Object.defineProperty(webCrypto, 'randomUUID', {
    configurable: true,
    writable: true,
    value: function randomUUID(): `${string}-${string}-${string}-${string}-${string}` {
      const b = getRandomValues(new Uint8Array(16))
      b[6] = (b[6]! & 0x0f) | 0x40
      b[8] = (b[8]! & 0x3f) | 0x80
      const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
    },
  })
}
