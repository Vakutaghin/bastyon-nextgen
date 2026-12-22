import type { SavedLogin } from '@nextgen/pocketnet/account/session'

interface VaultEntry {
  key: CryptoKey
  iv: Uint8Array<ArrayBuffer>
  ciphertext: ArrayBuffer
}

// NextGen's desktop model: a non-extractable WebCrypto key in the WebView's
// IndexedDB. Protects against plaintext exports, not code running in this origin.
async function access<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('barteron-auth', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('vault')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('vault', mode)
      const request = run(tx.objectStore('vault'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export const vault = {
  async save(login: SavedLogin) {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ])
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const bytes = new TextEncoder().encode(JSON.stringify(login))
    try {
      const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)
      await access('readwrite', (store) => store.put({ key, iv, ciphertext }, 'current'))
    } finally {
      bytes.fill(0)
    }
  },
  async load(): Promise<SavedLogin | undefined> {
    const entry = await access<VaultEntry | undefined>('readonly', (store) => store.get('current'))
    if (!entry) return
    const { key, iv, ciphertext } = entry
    const bytes = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext)
    )
    try {
      return JSON.parse(new TextDecoder().decode(bytes))
    } finally {
      bytes.fill(0)
    }
  },
  async clear() {
    await access('readwrite', (store) => store.delete('current'))
  },
}
