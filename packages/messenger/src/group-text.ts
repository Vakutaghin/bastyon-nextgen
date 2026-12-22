/** Фиксированный IV для AES-CBC шифрования аудио (bastyon-chat совместимость) */
export const AES_CBC_IV = new Uint8Array([
  19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34,
])

/** Соль для PBKDF2 деривации ключа */
export const PBKDF2_SALT = 'matrix.pocketnet'

/** Количество итераций PBKDF2 */
export const PBKDF2_ITERATIONS = 10_000

/**
 * Деривирует AES-CBC ключ из строки-секрета через PBKDF2.
 * Общий метод для шифрования и дешифрования аудио.
 */
export async function deriveAesCbcKey(secretStr: string): Promise<CryptoKey> {
  const enc = new TextEncoder()

  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(secretStr),
    'PBKDF2',
    false,
    ['deriveBits', 'deriveKey']
  )

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(PBKDF2_SALT),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-CBC', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

/**
 * Шифрует текст общим ключом группы (AES-CBC, hex).
 * Совместим с bastyon-chat: pcryptoFile.encrypt(utf8(text), commonKey) → hex.
 */
export async function encryptTextWithSecret(plaintext: string, secretStr: string): Promise<string> {
  const enc = new TextEncoder()
  const derivedKey = await deriveAesCbcKey(secretStr)
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-CBC', iv: AES_CBC_IV },
    derivedKey,
    enc.encode(plaintext)
  )
  return Array.from(new Uint8Array(cipherBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Дешифрует hex-тело группового сообщения общим ключом (AES-CBC).
 * Совместим с bastyon-chat: pcryptoFile.decrypt(Buffer.from(body, 'hex'), commonKey) → utf8.
 */
export async function decryptTextWithSecret(hexCipher: string, secretStr: string): Promise<string> {
  const bytes = Uint8Array.from(hexCipher.match(/../g) ?? [], (byte) => parseInt(byte, 16))
  const derivedKey = await deriveAesCbcKey(secretStr)
  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-CBC', iv: AES_CBC_IV },
    derivedKey,
    bytes as unknown as BufferSource
  )
  return new TextDecoder().decode(plainBuffer)
}
