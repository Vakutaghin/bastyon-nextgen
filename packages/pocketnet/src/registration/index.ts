import { checkActive } from './abort'
import { hasOtherOwner, nicknameError } from './nickname'
import type { Identity } from '../account/keys'
import { buildProfileTx, usable, type Unspent } from './profile-tx'

export interface RegistrationTransport {
  hosts: string[]
  read: (
    signal?: AbortSignal,
    host?: string
  ) => {
    <T>(method: string, parameters: unknown[]): Promise<T>
    host(): string
  }
  post: <T>(host: string, path: string, body: object, signal: AbortSignal) => Promise<T>
}

export interface Pending {
  name: string
  language: string
  funded?: boolean
  host?: string
  tx?: ReturnType<typeof buildProfileTx>
  sent?: boolean
}
export interface Challenge {
  host: string
  id: string
  img: string
}
interface Captcha {
  id: string
  img?: string
  done?: boolean
  result?: string
}
export type Progress = 'checking' | 'funding' | 'sending' | 'confirming'
async function waitFor<T>(signal: AbortSignal, check: () => Promise<T | undefined>) {
  const end = Date.now() + 300_000
  while (Date.now() < end) {
    checkActive(signal)
    const value = await check()
    checkActive(signal)
    if (value) return value
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', finish)
        resolve()
      }
      const timer = setTimeout(finish, 3000)
      signal.addEventListener('abort', finish)
    })
  }
  throw new Error('waiting')
}

export interface RegistrationOptions {
  signal: AbortSignal
  save: () => Promise<void>
  progress: (phase: Progress) => void
  answer?: { challenge: Challenge; text: string }
}

export function createRegistration({ hosts, read: createRpc, post }: RegistrationTransport) {
  const read = createRpc()
  async function checkName(name: string, address?: string) {
    if (nicknameError(name)) throw new Error('invalidName')
    const users = await read<{ address: string }[]>('getuseraddress', [name])
    if (!Array.isArray(users)) throw new Error('network')
    if (hasOtherOwner(users, address)) throw new Error('taken')
  }

  type Info = {
    info?: {
      wallet?: {
        addresses?: { registration?: { ready: boolean; unspents: number; queue: number } }
      }
    }
  }
  async function walletHost(signal: AbortSignal) {
    const servers = await Promise.all(
      hosts.map(async (host) => {
        const info = await post<Info>(host, 'info', {}, signal).catch(() => null)
        const wallet = info?.info?.wallet?.addresses?.registration
        return { host, queue: wallet?.ready && wallet.unspents > 0 ? wallet.queue || 0 : Infinity }
      })
    )
    const best = servers.sort((a, b) => a.queue - b.queue)[0]
    if (!best || !Number.isFinite(best.queue)) throw new Error('noWallet')
    return best.host
  }

  async function fund(
    identity: Identity,
    signal: AbortSignal,
    beforeRequest: (host: string) => Promise<void>,
    answer?: { challenge: Challenge; text: string }
  ) {
    const host = answer?.challenge.host ?? (await walletHost(signal))
    const signed = <T>(path: string, data: object) =>
      post<T>(host, path, { ...data, signature: identity.signature() }, signal)
    const captcha: Captcha = answer
      ? answer.challenge
      : await signed<Captcha>('captcha', { captcha: null })
    if (typeof captcha?.id !== 'string' || !captcha.id) throw new Error('wrongCaptcha')
    if (!captcha.done) {
      // Some proxies issue a ready challenge result. Others require the user's input.
      const text = answer?.text || captcha.result
      if (!text) {
        if (!captcha.img) throw new Error('wrongCaptcha')
        return { host, id: captcha.id, img: captcha.img }
      }
      const solved = await signed<Captcha>('makecaptcha', { captcha: captcha.id, text })
      if (!solved || solved.done === false || typeof solved.id !== 'string' || !solved.id)
        throw new Error('wrongCaptcha')
      captcha.id = solved.id
    }
    await beforeRequest(host)
    checkActive(signal)
    await signed('free/balance', {
      address: identity.address,
      captcha: captcha.id,
      key: 'registration',
    })
    return host
  }

  // A new or resumed registration must first check for an existing profile.
  // A saved signed transaction can be retried verbatim, never rebuilt on a timeout.
  async function register(
    identity: Identity,
    pending: Pending,
    opts: RegistrationOptions
  ): Promise<Challenge | undefined> {
    const { signal, progress, save, answer } = opts
    const { address } = identity
    let rpc = createRpc(signal, pending.host)
    const confirmed = async () => {
      const profiles = await rpc<{ address: string }[]>('getuserprofile', [[address], '1'])
      return profiles.some((p) => p.address === address)
    }
    if (await confirmed()) return
    checkActive(signal)
    // A saved transaction may already have reached the node, even without a receipt.
    // Only a manual resume and a definite "not found" allow replaying the same bytes.
    if (pending.tx && !pending.sent) {
      const { txid, hex } = pending.tx
      try {
        const known = await rpc<string | { txid?: string }>('getrawtransaction', [txid])
        if (known !== hex && (typeof known !== 'object' || known?.txid !== txid))
          throw new Error('waiting')
        pending.sent = true
        await save()
      } catch (error) {
        if ((error as { code?: number } | null)?.code !== -5) throw error
      }
    }
    const fundingInput = async () => {
      const coins = await rpc<Unspent[]>('txunspent', [[address], 0, 9999999])
      return coins.find((u) => usable(u, identity.script))
    }
    // If the funding response was lost, look for the coins before asking again.
    const received = !pending.funded && pending.host ? await fundingInput() : undefined
    if (received) pending.funded = true
    if (!pending.funded) {
      progress('checking')
      const result = await fund(
        identity,
        signal,
        async (host) => {
          pending.host = host
          await save()
        },
        answer
      )
      if (typeof result !== 'string') return result
      rpc = createRpc(signal, result)
      pending.funded = true
      await save()
    }
    if (!pending.tx) {
      progress('funding')
      const input = received ?? (await waitFor(signal, fundingInput))
      checkActive(signal)
      pending.tx = buildProfileTx(identity, input, pending.name, pending.language)
      try {
        await save()
      } catch (error) {
        delete pending.tx
        throw error
      }
    }
    if (!pending.sent) {
      checkActive(signal)
      progress('sending')
      const method = 'sendrawtransactionwithmessage'
      const { hex, message, txid } = pending.tx
      const host = rpc.host()
      try {
        const result = await post<unknown>(
          host,
          'rpc/' + method,
          {
            method,
            parameters: [hex, message, 'userInfo'],
            options: { auth: true },
            signature: identity.signature(),
          },
          signal
        )
        const reply = result as { txid?: string; hash?: string; txId?: string } | null
        const id = typeof result === 'string' ? result : (reply?.txid ?? reply?.hash ?? reply?.txId)
        if (id !== txid) throw new Error('network')
        pending.sent = true
        await save()
      } catch (error) {
        if (error instanceof Error && error.message === 'taken') {
          delete pending.tx
          await save()
          throw error
        }
        if (!signal.aborted && (await confirmed())) return
        throw error
      }
    }
    progress('confirming')
    await waitFor(signal, confirmed)
  }

  return { checkName, register }
}
