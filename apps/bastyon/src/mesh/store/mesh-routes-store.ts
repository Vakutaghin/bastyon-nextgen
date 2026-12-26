/**
 * Mesh-маршруты к собеседникам Bastyon: проверенные записи связки (binding.ts)
 * «адрес Bastyon → адрес в mesh-сети» — Reticulum (LXMF), MeshCore или
 * Meshtastic, у человека может быть по одному в каждой. По маршруту обычный
 * диалог с ним продолжается через mesh-сеть, когда сервер чатов недоступен.
 *
 * Маршрут узнаётся двумя путями:
 * - из чата Bastyon: собеседник поделился адресами (записи в зашифрованном
 *   теле сообщения);
 * - из самого сообщения LXMF: к первому сообщению в запуске приложение
 *   прикладывает свою запись Reticulum (поля FIELD_CUSTOM_* — другие клиенты
 *   их не видят). Так маршрут появляется, даже если чат Bastyon уже недоступен.
 *
 * Узнанный маршрут сразу учит сеть: Reticulum — ключу собеседника, радио —
 * его контакту (MeshCore) или ключу для ЛС (Meshtastic): без этого радио
 * собеседнику не напишет и его ЛС не расшифрует.
 *
 * Маршруты — на аккаунт, в localStorage; чистятся при выходе и удалении
 * аккаунта (storage-manager).
 */

import { dialogKeyOf, hasRadioCollision } from '../ids'
import { lxmfPolicy, type LxmfPolicy } from './lxmf-policy'
import { incomingChange, routeChanges } from './route-changes'
import { defineStore } from 'pinia'
import { ref } from 'vue'

import { useAuthStore } from '@/blockchain'
import { MESH_ROUTES_PREFIX } from '@/blockchain/constants/storage'
import {
  verifyBinding,
  verifyRevocation,
  signWithdrawalAck,
  verifyWithdrawalAck,
  type MeshBinding,
  type MeshNet,
} from '../binding'
import { ADV_TYPE, OUT_PATH_UNKNOWN } from '../meshcore/constants'
import { ownBindingsFor } from './own-bindings'
import { rnsLearn, type RnsCustom } from '../reticulum/rns-api'
import { useMeshConnectionStore } from './mesh-connection-store'
import { useMeshtasticConnectionStore } from './meshtastic-connection-store'
import { useReticulumStore } from './reticulum-store'

/** Тип данных приложения в сообщении LXMF, которым едет запись связки. */
export const BINDING_KIND = 'bastyon.binding/1'

/** В каком порядке пробовать маршруты: Reticulum шифрует сквозным образом. */
export const ROUTE_ORDER: MeshNet[] = ['lxmf', 'meshcore', 'meshtastic']

export interface MeshRoute {
  conflict?: boolean
  /** Адрес Bastyon собеседника. */
  contact: string
  binding: MeshBinding
  /** Откуда узнали: из чата Bastyon или из сообщения LXMF. */
  via: 'matrix' | 'lxmf'
  /** Имя собеседника — для контакта на радио (не подписано, только для вида). */
  name?: string
  /** Когда запомнили, мс. */
  learnedAt: number
}

type Routes = Record<string, Partial<Record<MeshNet, MeshRoute>>>

interface Stored {
  v: 2
  privacy?: LxmfPolicy
  changes?: unknown
  routes: Routes
  /** Кому свои адреса уже отправлены в чат Bastyon. */
  sharedWith: string[]
}

function storageKey(account: string): string {
  return `${MESH_ROUTES_PREFIX}${account}`
}

/** Имя для контакта на радио: MeshCore — до 31 байта, Meshtastic — длинное имя. */
function radioName(route: MeshRoute): string {
  const base = route.name?.trim() || `Bastyon ${route.contact.slice(0, 8)}`
  let out = ''
  for (const ch of base) {
    if (new TextEncoder().encode(out + ch).length > 31) break
    out += ch
  }
  return out
}

export const useMeshRoutesStore = defineStore('mesh-routes', () => {
  const routes = ref<Routes>({})
  const changes = routeChanges()
  const privacy = lxmfPolicy(
    ensureLoaded,
    save,
    () => Object.values(routes.value).flatMap((r) => (r.lxmf ? [r.lxmf] : [])),
    contactForDest
  )
  const unsaved = ref(false)
  const sharedWith = ref<string[]>([])
  let account: string | null = null
  const { accountKeys, ownBinding, ownBindings, clear } = ownBindingsFor(
    ensureLoaded,
    changes,
    ROUTE_ORDER
  )
  /** Кому в этом запуске своя запись уже ушла в сообщении LXMF. */
  const sentOverLxmf = new Set<string>()

  function ensureLoaded(): void {
    const current = useAuthStore().address ?? null
    if (current === account) return
    account = current
    clear()
    sentOverLxmf.clear()
    changes.entries.value = []
    privacy.restore()
    unsaved.value = false
    routes.value = {}
    sharedWith.value = []
    if (!current) return
    try {
      const raw = localStorage.getItem(storageKey(current))
      if (!raw) return
      const stored = JSON.parse(raw) as { v?: number; routes?: unknown; sharedWith?: unknown }
      privacy.restore((stored as Stored).privacy)
      changes.restore((stored as Stored).changes, current)
      // v1 — одна запись LXMF на человека; v2 — по записи на сеть.
      const lists: unknown[] =
        stored.v === 2
          ? Object.values((stored.routes ?? {}) as Routes).flatMap((r) => Object.values(r ?? {}))
          : Object.values((stored.routes ?? {}) as Record<string, MeshRoute>)
      // Каждая запись перепроверяется: localStorage мог поправить кто угодно.
      for (const item of lists) {
        const r = item as Partial<MeshRoute> | null
        const binding = verifyBinding(r?.binding)
        if (!r || !binding || binding.bastyon !== r.contact) continue
        if (blocked(binding.bastyon, binding.net, binding.ts)) continue
        routes.value[r.contact] = {
          ...routes.value[r.contact],
          [binding.net]: { ...(r as MeshRoute), binding },
        }
      }
      sharedWith.value = Array.isArray(stored.sharedWith) ? (stored.sharedWith as string[]) : []
    } catch {
      /* испорченная запись — маршрутов нет */
    }
  }

  function save(): boolean {
    if (!account || account !== useAuthStore().address) return false
    try {
      const stored: Stored = {
        v: 2,
        changes: changes.entries.value,
        privacy: privacy.policy.value,
        routes: routes.value,
        sharedWith: sharedWith.value,
      }
      localStorage.setItem(storageKey(account), JSON.stringify(stored))
      unsaved.value = false
      return true
    } catch {
      unsaved.value = true
      return false
    }
  }

  /** Маршруты к человеку — в порядке, в котором их пробовать. */
  function routesFor(contact: string | null | undefined): MeshRoute[] {
    ensureLoaded()
    const own = contact ? routes.value[contact] : undefined
    if (!own) return []
    return ROUTE_ORDER.flatMap((net) => {
      const route = own[net]
      if (!route) return []
      return [
        contactForDest(route.binding.dest, net) === contact ? route : { ...route, conflict: true },
      ]
    })
  }

  function routeFor(contact: string | null | undefined, net: MeshNet = 'lxmf'): MeshRoute | null {
    ensureLoaded()
    return (contact && routes.value[contact]?.[net]) || null
  }

  function contactForDest(dest: string, net: MeshNet = 'lxmf'): string | null {
    ensureLoaded()
    if (net === 'meshcore' && hasRadioCollision(useMeshConnectionStore().contacts, dest))
      return null
    const key = dialogKeyOf(net, dest)
    const matches = Object.values(routes.value)
      .map((byNet) => byNet[net])
      .filter((r) => r && dialogKeyOf(net, r.binding.dest) === key)
    const only = matches.length === 1 ? matches[0] : null
    return only?.binding.dest === dest.toLowerCase() ? only.contact : null
  }

  /**
   * Научить сеть маршруту: узел Reticulum — ключу собеседника; MeshCore —
   * контакту на радио; Meshtastic — ключу узла для ЛС. Без сети — позже
   * (teachRadios при подключении).
   */
  function teach(route: MeshRoute): void {
    const b = route.binding
    if (contactForDest(b.dest, b.net) !== route.contact) return
    if (b.net === 'lxmf') {
      if (useReticulumStore().status !== 'running') return
      void rnsLearn(b.dest, b.key).catch(() => {})
      return
    }
    if (b.net === 'meshcore') {
      const session = useMeshConnectionStore().session
      if (!session || session.contacts.has(b.dest)) return
      void session
        .addContact({
          publicKey: b.dest,
          type: ADV_TYPE.CHAT,
          flags: 0,
          outPathLen: OUT_PATH_UNKNOWN,
          name: radioName(route),
          lastAdvert: 0,
          lat: null,
          lon: null,
          lastMod: 0,
        })
        .catch(() => {})
      return
    }
    const mt = useMeshtasticConnectionStore().session
    const num = parseInt(b.dest, 16) >>> 0
    if (!mt || mt.node(num)?.user?.publicKey) return
    void mt.addContact(num, { publicKey: b.key, longName: radioName(route) }).catch(() => {})
  }

  /**
   * Запомнить маршруты из записей связки (одна или список), если они
   * подлинные. `expect` — чьи они должны быть: собеседник чата Bastyon или
   * отправитель сообщения LXMF. Из двух записей одной сети верна новее.
   */
  function learn(
    raw: unknown,
    via: MeshRoute['via'],
    expect: { contact?: string; net?: MeshNet; dest?: string; name?: string } = {}
  ): MeshRoute[] {
    ensureLoaded()
    const learnt: MeshRoute[] = []
    for (const item of Array.isArray(raw) ? raw.slice(0, ROUTE_ORDER.length) : [raw]) {
      const binding = verifyBinding(item)
      if (!binding || !account || binding.bastyon === account) continue
      if (expect.contact && binding.bastyon !== expect.contact) continue
      if (expect.net && binding.net !== expect.net) continue
      if (expect.dest && binding.dest !== expect.dest.toLowerCase()) continue
      if (blocked(binding.bastyon, binding.net, binding.ts)) continue
      const known = routes.value[binding.bastyon]?.[binding.net]
      if (known && known.binding.ts >= binding.ts) {
        // The same signed route can arrive over LXMF before Matrix sync.
        if (via === 'matrix' && known.binding.sig === binding.sig) known.via = 'matrix'
        learnt.push(known)
        continue
      }
      const route: MeshRoute = {
        contact: binding.bastyon,
        binding,
        via:
          via === 'lxmf' && known?.via === 'matrix' && known.binding.dest === binding.dest
            ? 'matrix'
            : via,
        name: expect.name ?? known?.name,
        learnedAt: Date.now(),
      }
      routes.value = {
        ...routes.value,
        [binding.bastyon]: { ...routes.value[binding.bastyon], [binding.net]: route },
      }
      learnt.push(route)
      teach(route)
    }
    if (learnt.length > 0) save()
    return learnt
  }

  function blocked(contact: string, net: MeshNet, ts: number) {
    return (changes.find(contact, net, true)?.ts ?? -1) >= ts
  }
  function remove(contact: string, net: MeshNet) {
    const byNet = routes.value[contact]
    const previous = byNet?.[net]
    if (byNet) delete byNet[net]
    save()
    if (previous) {
      const remaining = contactForDest(previous.binding.dest, net)
      const route = routeFor(remaining, net)
      if (route) teach(route)
    }
  }
  function forget(contact: string, net: MeshNet) {
    const b = routeFor(contact, net)?.binding
    if (!b) return
    changes.put({ kind: 'forgotten', net, contact, ts: b.ts })
    remove(contact, net)
  }
  function receiveRevocation(raw: unknown, contact: string) {
    ensureLoaded()
    if (!account || contact === account) return false
    const proof = verifyRevocation(raw, contact, account)
    if (
      !proof ||
      blocked(contact, proof.net, proof.ts) ||
      (routeFor(contact, proof.net)?.binding.ts ?? 0) > proof.ts
    )
      return false
    changes.put({ kind: 'received', contact, net: proof.net, ts: proof.ts, proof })
    remove(contact, proof.net)
    return true
  }
  function revoke(contact: string, net: MeshNet) {
    ensureLoaded()
    const keys = accountKeys()
    if (!keys || !contact || contact === account) return null
    const proof = changes.start(keys, contact, net)
    save()
    return proof
  }
  function changesFor(contact: string) {
    ensureLoaded()
    return changes.entries.value.filter(
      (c) => c.contact === contact && (!incomingChange(c.kind) || !routeFor(contact, c.net))
    )
  }

  /** После запуска узла Reticulum — все известные ключи собеседников. */
  function teachNode(): void {
    ensureLoaded()
    for (const byNet of Object.values(routes.value)) if (byNet.lxmf) teach(byNet.lxmf)
  }

  /** Радио подключилось — контакты и ключи собеседников по маршрутам. */
  function teachRadios(): void {
    ensureLoaded()
    for (const byNet of Object.values(routes.value)) {
      if (byNet.meshcore) teach(byNet.meshcore)
      if (byNet.meshtastic) teach(byNet.meshtastic)
    }
  }

  function returnAllowed(contact: string, dest: string) {
    ensureLoaded()
    const last = changes.find(contact, 'lxmf', false)
    return (
      contactForDest(dest) === contact &&
      !privacy.blockedContact(contact) &&
      (!last || last.kind === 'shared')
    )
  }

  /**
   * Своя запись Reticulum для сообщения LXMF собеседнику по маршруту: к
   * первому в этом запуске — так он узнает маршрут, даже если чат Bastyon
   * недоступен.
   */
  async function customFor(dest: string): Promise<RnsCustom | undefined> {
    const contact = contactForDest(dest, 'lxmf')
    if (!contact || sentOverLxmf.has(dest) || !returnAllowed(contact, dest)) return undefined
    const binding = await ownBinding()
    if (!binding || binding.bastyon !== account || !returnAllowed(contact, dest)) return undefined
    return { kind: BINDING_KIND, data: JSON.stringify(binding) }
  }

  function acceptedBinding(dest: string, custom: RnsCustom) {
    const contact = contactForDest(dest)
    if (!contact || custom.kind !== BINDING_KIND || !returnAllowed(contact, dest)) return
    const binding = verifyBinding(JSON.parse(custom.data))
    if (!binding || binding.bastyon !== account) return
    changes.shared(contact, binding)
    save()
    sentOverLxmf.add(dest)
  }

  function restoreWithdrawal(raw: unknown, contact: string) {
    ensureLoaded()
    const proof = account && verifyRevocation(raw, account, contact)
    if (!proof) return
    changes.put({ kind: 'sent', net: proof.net, ts: proof.ts, contact, proof })
    save()
  }

  function acknowledge(contact: string, net: MeshNet) {
    ensureLoaded()
    const state = changes.find(contact, net, true)
    const keys = accountKeys()
    if (!keys || state?.kind !== 'received' || routeFor(contact, net) || !save()) return null
    return signWithdrawalAck(keys, state.proof)
  }

  function restoreAck(raw: unknown, contact: string, mine: boolean) {
    ensureLoaded()
    if (!account) return
    const ack = verifyWithdrawalAck(raw, mine ? contact : account, mine ? account : contact)
    if (!ack) return
    const { proof } = ack
    if (
      !changes.put({
        kind: mine ? 'acknowledged' : 'confirmed',
        net: proof.net,
        ts: proof.ts,
        contact,
        proof,
        ack,
      })
    )
      return
    if (mine && (routeFor(contact, proof.net)?.binding.ts ?? 0) <= proof.ts)
      remove(contact, proof.net)
    else save()
  }

  function recipients() {
    ensureLoaded()
    return changes.entries.value.filter((c) => !incomingChange(c.kind)).sort((a, b) => b.ts - a.ts)
  }

  /** Свои адреса ушли собеседнику в чат Bastyon. */
  function markShared(contact: string, bindings: MeshBinding[] = []): void {
    ensureLoaded()
    for (const b of bindings) if (b.bastyon === account) changes.shared(contact, b)
    if (!sharedWith.value.includes(contact)) sharedWith.value = [...sharedWith.value, contact]
    save()
  }

  function hasShared(contact: string): boolean {
    ensureLoaded()
    return sharedWith.value.includes(contact)
  }

  /** Смена аккаунта или выход. */
  function reset(): void {
    account = null
    clear()
    sentOverLxmf.clear()
    changes.entries.value = []
    privacy.restore()
    unsaved.value = false
    routes.value = {}
    sharedWith.value = []
  }

  return {
    routes,
    unsaved,
    recipients,
    acknowledge,
    restoreAck,
    lxmfSettings: privacy.settings,
    setLxmfRule: privacy.setRule,
    toggleLxmfBlock: privacy.toggleBlock,
    setKnownOnly: privacy.knownOnly,
    acceptsLxmf: privacy.accept,
    blockedDest: privacy.blockedDest,
    blockedContact: privacy.blockedContact,
    ensureLoaded,
    routesFor,
    changesFor,
    forget,
    revoke,
    receiveRevocation,
    routeFor,
    contactForDest,
    learn,
    teachNode,
    teachRadios,
    ownBinding,
    ownBindings,
    customFor,
    acceptedBinding,
    returnAllowed,
    restoreWithdrawal,
    markShared,
    hasShared,
    reset,
  }
})
