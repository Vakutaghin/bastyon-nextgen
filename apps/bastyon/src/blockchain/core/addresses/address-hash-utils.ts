/**
 * Низкоуровневые криптографические утилиты для формирования адресов:
 * двойной SHA-256, hash160 (SHA-256 + RIPEMD-160), Base58Check, Bech32.
 */

// Buffer polyfill для браузера (side-effect: устанавливает globalThis.Buffer)
import { Buffer } from '../../utils/buffer-polyfill'
import { hash160, hash256, toBase58Check } from '@nextgen/pocketnet/account/address'

// bech32 экспортирует только именованные { bech32, bech32m } — дефолтного
// экспорта нет, поэтому `import bech32 from 'bech32'` давал namespace без
// .toWords/.encode и ронял toBech32() (генерацию P2WPKH-адресов).
import { bech32 } from 'bech32'

export const localHash256 = (data: Buffer) => Buffer.from(hash256(data))
export const localHash160 = (data: Buffer) => Buffer.from(hash160(data))
export { toBase58Check }

export function toBech32(hash: Buffer, version: number, prefix: string): string {
  const words = bech32.toWords(hash)
  words.unshift(version)
  return bech32.encode(prefix, words)
}
