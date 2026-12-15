/**
 * Топ аккаунтов (страница `/top`): список из `services/top-accounts`, профили —
 * по мере прокрутки, только тех строк, до которых дошли.
 *
 * Список живёт полчаса: нода пересчитывает репутацию с каждым блоком, но
 * места за это время почти не меняются, а сбор — несколько секунд. Устаревший
 * список пересобирается при следующем открытии страницы, а пока идёт сбор,
 * виден прежний.
 */

import { defineStore } from 'pinia'

import {
  PROFILE_BATCH,
  fetchProfileBatch,
  fetchTopByReputation,
  type TopEntry,
} from '@/services/top-accounts'
import type { UserProfile } from '@/types/rpc-responses/user-get'

const FRESH_MS = 30 * 60 * 1000

export const useTopAccountsStore = defineStore('topAccounts', {
  state: () => ({
    status: 'idle' as 'idle' | 'loading' | 'ready' | 'error',
    entries: [] as TopEntry[],
    loadedAt: 0,
    profiles: {} as Record<string, UserProfile>,
  }),

  actions: {
    /** Собрать топ, если его ещё нет или он устарел. */
    async load(force = false): Promise<void> {
      if (loading.has(this.$state)) return
      if (!force && this.status === 'ready' && Date.now() - this.loadedAt < FRESH_MS) return
      loading.add(this.$state)
      if (!this.entries.length) this.status = 'loading'
      try {
        const { entries, profiles } = await fetchTopByReputation()
        if (!entries.length) throw new Error('top accounts: empty list')
        this.entries = entries
        this.rememberProfiles(profiles)
        this.loadedAt = Date.now()
        this.status = 'ready'
      } catch (e) {
        console.warn('[top-accounts] load failed', e)
        this.status = this.entries.length ? 'ready' : 'error'
      } finally {
        loading.delete(this.$state)
      }
    },

    rememberProfiles(profiles: UserProfile[]): void {
      const next = { ...this.profiles }
      for (const p of profiles) if (p?.address) next[p.address] = p
      this.profiles = next
    },

    // Поиск должен дождаться и тех профилей, которые уже запросила первая
    // страница. Сохраняем удачные пачки независимо от ошибок соседних.
    async ensureProfiles(addresses: readonly string[]): Promise<boolean> {
      let pending = requests.get(this.$state)
      if (!pending) {
        pending = new Map()
        requests.set(this.$state, pending)
      }
      const wait = new Set<Promise<boolean>>()
      const missing: string[] = []
      for (const address of new Set(addresses)) {
        if (this.profiles[address]) continue
        const active = pending.get(address)
        if (active) wait.add(active)
        else missing.push(address)
      }
      for (let i = 0; i < missing.length; i += PROFILE_BATCH) {
        const batch = missing.slice(i, i + PROFILE_BATCH)
        const task = fetchProfileBatch(batch)
          .then((profiles) => {
            this.rememberProfiles(profiles)
            return true
          })
          .catch((error) => {
            console.warn('[top-accounts] profiles failed', error)
            return false
          })
          .finally(() => {
            for (const address of batch) pending.delete(address)
          })
        for (const address of batch) pending.set(address, task)
        wait.add(task)
      }
      return (await Promise.all(wait)).every(Boolean)
    },
  },
})

// В dev-режиме Pinia оборачивает каждый вызов действия в отдельный Proxy.
// У всех действий одного хранилища при этом один и тот же $state.
const loading = new WeakSet<object>()
const requests = new WeakMap<object, Map<string, Promise<boolean>>>()
