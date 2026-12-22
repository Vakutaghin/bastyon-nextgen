import { ripemd160 } from '@noble/hashes/legacy'
import { sha256 } from '@noble/hashes/sha2'
import { concatBytes } from '@noble/hashes/utils'
import { createBase58check } from '@scure/base'

export const hash160 = (data: Uint8Array) => ripemd160(sha256(data))
export const hash256 = (data: Uint8Array) => sha256(sha256(data))
export const base58check = createBase58check(sha256)

export function toBase58Check(hash: Uint8Array, prefix: number) {
  if (hash.length !== 20 || !Number.isInteger(prefix) || prefix < 0 || prefix > 255)
    throw new Error('invalidAddress')
  return base58check.encode(concatBytes(Uint8Array.of(prefix), hash))
}
