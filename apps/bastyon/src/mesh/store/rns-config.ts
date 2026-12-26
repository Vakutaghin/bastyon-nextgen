import { ref } from 'vue'
import { useAuthStore } from '@/blockchain'
import { RNS_CONFIG_PREFIX } from '@/blockchain/constants/storage'
import type { RnsInterface } from '../reticulum/rns-api'
import { deliveryMinutes } from './rns-delivery'

export interface RnsConfig {
  interfaces: RnsInterface[]
  displayName: string
  propagationNode: string | null
  syncMinutes: number
  /** Поднимать узел при входе в аккаунт. */
  autostart: boolean
}

const DEFAULT_CONFIG: RnsConfig = {
  interfaces: [{ kind: 'auto' }],
  displayName: '',
  propagationNode: null,
  syncMinutes: 0,
  autostart: false,
}

function configKey(address: string): string {
  return `${RNS_CONFIG_PREFIX}${address}`
}

function loadConfig(address: string | null): RnsConfig {
  if (!address) return { ...DEFAULT_CONFIG }
  try {
    const raw = localStorage.getItem(configKey(address))
    if (!raw) return { ...DEFAULT_CONFIG }
    const value = { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<RnsConfig>) }
    value.syncMinutes = deliveryMinutes(value.syncMinutes)
    value.autostart = value.autostart === true
    return value
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

export function useRnsConfig() {
  let account: string | null = null
  const config = ref<RnsConfig>({ ...DEFAULT_CONFIG })
  const unsaved = ref(false)
  function ensureConfig(): void {
    const current = useAuthStore().address ?? null
    if (current === account) return
    account = current
    unsaved.value = false
    config.value = loadConfig(current)
  }

  function saveConfig(): void {
    if (!account) return
    try {
      localStorage.setItem(configKey(account), JSON.stringify(config.value))
      unsaved.value = false
    } catch {
      unsaved.value = true
    }
  }

  function resetConfig() {
    account = null
    unsaved.value = false
    config.value = { ...DEFAULT_CONFIG }
  }
  return { config, unsaved, ensureConfig, saveConfig, resetConfig, owner: () => account }
}
