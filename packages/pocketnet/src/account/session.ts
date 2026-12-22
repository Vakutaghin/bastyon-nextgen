import { publish, type PublishPort, type DealPayment } from '../actions/publish'
import type { LegacyTxObject } from '../actions/objects'
import type { T_RpcRequestParams } from '../network/types'
import { checkActive } from '../registration/abort'
import { recover, type Identity } from './keys'
import type { createRegistration, Pending, RegistrationOptions } from '../registration'

export interface SavedLogin {
  secret: string
  pending?: Pending
}

export type CheckpointKey = Pick<Identity, 'publicKey' | 'registrationKey'>
export interface LoginStorage {
  vault: {
    load(): Promise<SavedLogin | undefined>
    save(login: SavedLogin): Promise<void>
    clear(): Promise<void>
  }
  readCheckpoint(key: CheckpointKey): Promise<Pending | undefined>
  checkpoint(key: CheckpointKey, state?: Pending): Promise<void>
}

export function createLocalSession(
  { vault, readCheckpoint, checkpoint }: LoginStorage,
  { checkName, register }: ReturnType<typeof createRegistration>
) {
  let identity: Identity | undefined
  let pending: Pending | undefined
  let remembered = false
  let restoreFailed = false
  let generation = 0
  let restoring = false
  let clearing = false
  let active: Promise<unknown> | undefined
  let controller: AbortController | undefined

  // Do not queue a second click. Logout cancels reads and drains a storage write
  // before clearing the slot, even if IndexedDB completed the write late.
  function exclusive<T>(run: (signal: AbortSignal) => Promise<T>) {
    if (active || restoring || clearing) return Promise.reject<T>(new Error('active'))
    controller = new AbortController()
    const operation = run(controller.signal).finally(() => {
      active = undefined
      controller = undefined
    })
    active = operation
    return operation
  }

  async function restore() {
    if (identity || active || restoring || clearing) return
    const visit = ++generation
    restoring = true
    try {
      const saved = await vault.load()
      if (visit !== generation) return
      restoreFailed = false
      if (!saved) return
      const next = await recover(saved.secret)
      if (visit !== generation) return next.destroy()
      identity = next
      pending = saved.pending
      remembered = true
    } catch {
      if (visit === generation) restoreFailed = true
    } finally {
      restoring = false
    }
  }

  function start(secret: string, remember: boolean, registration?: Pending) {
    return exclusive(async (signal) => {
      if (identity) throw new Error('active')
      if (restoreFailed) throw new Error('storage')
      const next = await recover(secret)
      try {
        checkActive(signal)
        const recovered = await readCheckpoint(next)
        const state = recovered ?? registration
        checkActive(signal)
        if (remember) {
          await vault.save({ secret, pending: state })
          remembered = true
          if (recovered) await checkpoint(next)
        } else if (registration && !recovered) {
          await checkpoint(next, registration)
        }
        identity = next
        pending = state
      } catch {
        next.destroy()
        if (remembered) restoreFailed = true
        throw new Error('storage')
      }
      checkActive(signal)
    })
  }

  async function clear() {
    if (clearing) throw new Error('active')
    clearing = true
    generation++
    controller?.abort()
    const interruptedRestore = restoring
    try {
      await active?.catch(() => undefined)
      if (pending && identity && !remembered) await checkpoint(identity)
      if (remembered || restoreFailed || interruptedRestore) await vault.clear()
      restoreFailed = false
      identity?.destroy()
      identity = undefined
      pending = undefined
      remembered = false
    } catch {
      if (!identity) restoreFailed = true
      throw new Error('storage')
    } finally {
      clearing = false
    }
  }

  async function save(owner: Identity, state?: Pending) {
    try {
      if (!remembered) return await checkpoint(owner, state)
      const saved = await vault.load()
      if (!saved) throw new Error('storage')
      const existing = await recover(saved.secret)
      existing.destroy()
      if (existing.address !== owner.address) throw new Error('storage')
      await vault.save({ secret: saved.secret, pending: state })
    } catch {
      throw new Error('storage')
    }
  }

  function beginProfile(name: string, language: string) {
    return exclusive(async (signal) => {
      if (!identity || pending) throw new Error('noRegistration')
      await checkName(name, identity.address)
      checkActive(signal)
      const state = { name, language }
      await save(identity, state)
      pending = state
    })
  }

  function resume(name: string, options: Omit<RegistrationOptions, 'save'>) {
    return exclusive(async (signal) => {
      if (!pending || !identity) throw new Error('noRegistration')
      const owner = identity
      const state = pending
      const cancel = () => controller?.abort()
      if (options.signal.aborted) cancel()
      options.signal.addEventListener('abort', cancel, { once: true })
      try {
        checkActive(signal)
        if (!state.tx && name !== state.name) {
          await checkName(name, owner.address)
          checkActive(signal)
          await save(owner, { ...state, name })
          state.name = name
        }
        const challenge = await register(owner, state, {
          ...options,
          signal,
          save: () => save(owner, state),
        })
        checkActive(signal)
        if (challenge) return challenge
        await save(owner)
        pending = undefined
      } finally {
        options.signal.removeEventListener('abort', cancel)
      }
    })
  }

  return {
    restore,
    start,
    clear,
    beginProfile,
    resume,
    get restoreFailed() {
      return restoreFailed
    },
    get pendingName() {
      return pending?.name
    },
    get lockedName() {
      return !!pending?.tx
    },
    get address() {
      return !clearing && !pending ? identity?.address : undefined
    },
    matrixAccount() {
      const user = identity
      if (clearing || !user || pending) throw new Error('not_authenticated')
      return { ...user.matrixAccount(), current: () => !clearing && !pending && identity === user }
    },
    async publish(
      application: string,
      obj: LegacyTxObject | DealPayment,
      port: Pick<PublishPort, 'coins' | 'inspect' | 'post'>
    ) {
      const user = identity
      if (!user || clearing || pending) throw new Error('not_authenticated')
      const check = () => {
        if (user !== identity || pending || clearing) throw new Error('not_authenticated')
      }
      const result = await publish(application, user.address, obj, {
        ...port,
        check,
        signer: () => user,
        post: (request: T_RpcRequestParams) =>
          port.post({ ...request, signature: user.signature() }),
      })
      check()
      return result
    },
    sign(text: string, appId: string) {
      if (clearing || !identity || pending) throw new Error('not_authenticated')
      if (text !== 'auth') throw new Error('unsupported_signature')
      return identity.signature(text + '/' + appId)
    },
  }
}
