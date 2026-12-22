import { HDKey } from '@scure/bip32'
import { getMainAddressPath, MESSENGER_KEY_COUNT } from './paths'

export function deriveAccountKey(seed: Uint8Array, path = getMainAddressPath()) {
  const root = HDKey.fromMasterSeed(seed)
  try {
    const child = root.derive(path)
    try {
      if (!child.privateKey) throw new Error('invalidKey')
      return Uint8Array.from(child.privateKey)
    } finally {
      child.wipePrivateData()
    }
  } finally {
    root.wipePrivateData()
  }
}

// Project only what the caller needs before releasing the temporary children.
export function messengerKeys<T>(key: Uint8Array, project: (child: HDKey) => T): T[] {
  const root = HDKey.fromMasterSeed(key)
  try {
    return Array.from({ length: MESSENGER_KEY_COUNT }, (_, index) => {
      const child = root.derive("m/33'/0'/0'/" + (index + 1) + "'")
      try {
        return project(child)
      } finally {
        child.wipePrivateData()
      }
    })
  } finally {
    root.wipePrivateData()
  }
}
