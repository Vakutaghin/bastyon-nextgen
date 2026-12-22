import { ref } from 'vue'
import { createLocalSession } from '@nextgen/pocketnet/account/session'
import { registration } from './registration'
import { checkpoint, readCheckpoint } from './checkpoint'
import { vault } from './vault'

export type DesktopAuth = ReturnType<typeof createDesktopAuth>

export function createDesktopAuth() {
  const open = ref(false)
  const session = createLocalSession({ vault, readCheckpoint, checkpoint }, registration)
  let inbox: ReturnType<typeof import('@nextgen/messenger/inbox').createInbox> | undefined
  function disconnect() {
    if (inbox) window.removeEventListener('pagehide', disconnect)
    inbox?.close()
    inbox = undefined
  }
  let completingProfile = false
  let request: Promise<void> | undefined
  let resolve: (() => void) | undefined

  function close() {
    completingProfile = false
    open.value = false
    resolve?.()
    request = undefined
    resolve = undefined
  }

  function prompt() {
    if (!request) {
      request = new Promise<void>((done) => {
        resolve = done
      })
      open.value = true
    }
    return request
  }

  return {
    open,
    prompt,
    async beginProfile(name: string, language: string) {
      if (!completingProfile) throw new Error('noRegistration')
      disconnect()
      await session.beginProfile(name, language)
    },
    completeProfile() {
      if (!session.address || request) return
      completingProfile = true
      return prompt()
    },
    get completingProfile() {
      return completingProfile
    },
    close,
    restore: session.restore,
    clear() {
      disconnect()
      return session.clear()
    },
    async messenger(
      profiles: Parameters<typeof import('@nextgen/messenger/inbox').createInbox>[0]['profiles']
    ) {
      const owner = session.address
      await import('./matrix-compat')
      const { createInbox } = await import('@nextgen/messenger/inbox')
      if (!owner || owner !== session.address) throw new Error('not_authenticated')
      if (!inbox) {
        inbox = createInbox({ ...session.matrixAccount(), profiles })
        window.addEventListener('pagehide', disconnect, { once: true })
      }
      return inbox
    },
    async start(...args: Parameters<typeof session.start>) {
      await session.start(...args)
      if (session.address) close()
    },
    async resume(...args: Parameters<typeof session.resume>) {
      const challenge = await session.resume(...args)
      if (!challenge) close()
      return challenge
    },
    get restoreFailed() {
      return session.restoreFailed
    },
    get pendingName() {
      return session.pendingName
    },
    get lockedName() {
      return session.lockedName
    },
    get address() {
      return session.address
    },
    sign: session.sign,
    publish: session.publish,
  }
}
