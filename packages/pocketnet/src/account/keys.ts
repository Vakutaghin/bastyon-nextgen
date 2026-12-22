import { secp256k1 } from '@noble/curves/secp256k1'
import { hmac } from '@noble/hashes/hmac'
import { hash256, hash160, base58check, toBase58Check } from './address'
import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils'
import { deriveAccountKey, messengerKeys } from './derivation'
import { ACCOUNT_PREFIX, WIF_PREFIX } from './paths'
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist as english } from '@scure/bip39/wordlists/english'
import russian from 'bip39russian/src/wordlists/russian.json' with { type: 'json' }

const russianWords = russian.map((word) => word.normalize('NFKD'))
export const newPhrase = () => generateMnemonic(english, 128)

async function validPhrase(phrase: string) {
  if (validateMnemonic(phrase, english) || validateMnemonic(phrase, russianWords)) return true
  const dictionaries = await import('./wordlists')
  return Object.values(dictionaries).some((words) => validateMnemonic(phrase, words))
}

async function decode(value: string) {
  if (/^[\da-f]{64}$/i.test(value)) return { key: hexToBytes(value), compressed: true }
  if (!/\s/.test(value)) {
    if (value.length < 50 || value.length > 52) throw new Error('invalidKey')
    const bytes = base58check.decode(value)
    if (
      bytes[0] !== WIF_PREFIX ||
      !(bytes.length === 33 || (bytes.length === 34 && bytes[33] === 1))
    ) {
      throw new Error('invalidKey')
    }
    return { key: bytes.slice(1, 33), compressed: bytes.length === 34 }
  }
  const phrase = value.toLowerCase().split(/\s+/).join(' ')
  if (!(await validPhrase(phrase))) throw new Error('invalidKey')
  const seed = mnemonicToSeedSync(phrase)
  try {
    const key = deriveAccountKey(seed)
    return { key, compressed: true }
  } finally {
    seed.fill(0)
  }
}

export type Identity = Awaited<ReturnType<typeof recover>>

// Keep signing material out of Pinia, storage settings, logs and RPC objects.
export async function recover(secret: string) {
  if (secret.length > 1024) throw new Error('invalidKey')
  const { key, compressed } = await decode(secret.trim()).catch(() => {
    throw new Error('invalidKey')
  })
  if (!secp256k1.utils.isValidPrivateKey(key)) throw new Error('invalidKey')
  const publicKey = secp256k1.getPublicKey(key, compressed)
  const hash = hash160(publicKey)
  const address = toBase58Check(hash, ACCOUNT_PREFIX)
  return {
    address,
    publicKey,
    script: '76a914' + bytesToHex(hash) + '88ac',
    // A temporary login keeps no credential on disk. Only the same private key
    // can unlock the registration checkpoint after a restart.
    async registrationKey() {
      const bytes = Uint8Array.from(
        hmac(sha256, key, utf8ToBytes('barteron/registration/v1/' + address))
      )
      try {
        return await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
      } finally {
        bytes.fill(0)
      }
    },
    destroy() {
      key.fill(0)
    },
    signDigest: (digest: Uint8Array) => secp256k1.sign(digest, key).toDERRawBytes(),
    signature(data = 'pocketnetproxy') {
      // API v1, NextGen core/signatures/api-signature. Callers only pass ASCII.
      const nonce =
        'date=' + new Date().toISOString() + ',exp=360,s=' + bytesToHex(utf8ToBytes(data))
      const signature = secp256k1.sign(sha256(utf8ToBytes(nonce)), key).toCompactHex()
      return { nonce, signature, pubkey: bytesToHex(publicKey), address, v: 1 }
    },
    matrixAccount() {
      return {
        owner: address,
        password: bytesToHex(hash256(utf8ToBytes(bytesToHex(key)))),
        keys: messengerKeys(key, (child) => ({
          private: bytesToHex(child.privateKey!),
          public: bytesToHex(child.publicKey!),
        })),
      }
    },
    messengerKeys() {
      return messengerKeys(key, (child) => bytesToHex(child.publicKey!))
    },
  }
}
