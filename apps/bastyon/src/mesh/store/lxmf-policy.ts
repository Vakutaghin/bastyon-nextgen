import { ref } from 'vue'
import type { MeshRoute } from './mesh-routes-store'
import { rnsStored } from '../reticulum/rns-api'

export type LxmfRule = 'allow' | 'block'
type Rule = { dest: string; rule: LxmfRule; contact?: string }
export type LxmfPolicy = { knownOnly: boolean; rules: Rule[] }
const valid = (dest: unknown) => typeof dest === 'string' && /^[a-f0-9]{32}$/.test(dest)

// A cached announce or an unsolicited first packet is not a trusted contact.
export function lxmfPolicy(
  load: () => void,
  save: () => boolean,
  routes: () => MeshRoute[],
  resolve: (dest: string) => string | null
) {
  const policy = ref<LxmfPolicy>({ knownOnly: false, rules: [] })
  function restore(value?: LxmfPolicy) {
    policy.value = {
      knownOnly: value?.knownOnly === true,
      rules: Array.isArray(value?.rules)
        ? value.rules.filter(
            (r) =>
              valid(r?.dest) &&
              ['block', 'allow'].includes(r.rule) &&
              (r.contact === undefined || typeof r.contact === 'string')
          )
        : [],
    }
  }
  function settings() {
    load()
    return policy.value
  }
  function blockedContact(contact: string) {
    return settings().rules.some(
      (r) =>
        r.rule === 'block' &&
        (r.contact === contact ||
          routes().some((item) => item.contact === contact && item.binding.dest === r.dest))
    )
  }
  function blockedDest(dest: string) {
    const key = dest.toLowerCase()
    return settings().rules.some(
      (r) =>
        r.rule === 'block' &&
        (r.dest === key ||
          (r.contact &&
            routes().some((item) => item.contact === r.contact && item.binding.dest === key)))
    )
  }
  function accept(dest: string, verified: boolean) {
    const key = dest.toLowerCase()
    if (blockedDest(key)) return false
    if (!policy.value.knownOnly) return true
    if (!verified) return false
    if (policy.value.rules.some((r) => r.dest === key && r.rule === 'allow')) return true
    const contact = resolve(key)
    return (
      !!contact &&
      routes().some((r) => r.contact === contact && r.via === 'matrix' && r.binding.dest === key)
    )
  }
  function setRule(address: string, rule: LxmfRule | null) {
    const dest = address.trim().toLowerCase()
    if (!valid(dest)) return false
    if (rule === 'allow' && blockedDest(dest)) return false
    const list = settings().rules.filter((r) => r.dest !== dest)
    if (rule)
      list.push({
        dest,
        rule,
        contact: rule === 'block' ? (resolve(dest) ?? undefined) : undefined,
      })
    policy.value.rules = list
    return save()
  }
  function toggleBlock(dest: string) {
    const contact = resolve(dest)
    const rule = settings().rules.find(
      (r) => r.rule === 'block' && (r.dest === dest || (!!contact && r.contact === contact))
    )
    return setRule(rule?.dest ?? dest, rule ? null : 'block')
  }
  return {
    toggleBlock,
    policy,
    restore,
    settings,
    setRule,
    accept,
    blockedContact,
    blockedDest,
    knownOnly(value: boolean) {
      settings().knownOnly = value
      return save()
    },
  }
}

// Consume deliberately discarded PN copies so later syncs cannot refill
// the inbox. This is local queue management, never a reply to the author.
export function discardLxmf(receipt?: string) {
  if (receipt) void rnsStored(receipt).catch(() => {})
}
