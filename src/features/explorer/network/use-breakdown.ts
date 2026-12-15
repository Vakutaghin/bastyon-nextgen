import type { CountShare, NodeRow } from '@/services/network-map/network-stats'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export function useBreakdown(p: {
  rows: NodeRow[]
  versions: { versions: CountShare<string>[]; unknown: number }
  percent: (share: number) => string
}) {
  const { t } = useI18n()

  function groups<K extends string>(
    keys: readonly K[],
    keyOf: (row: NodeRow) => K,
    colors: Record<K, string>
  ) {
    const total = p.rows.length || 1
    return keys
      .map((key) => {
        const count = p.rows.filter((row) => keyOf(row) === key).length
        return { key, count, share: count / total, color: colors[key] }
      })
      .filter((item) => item.count)
  }

  const kinds = computed(() =>
    groups(['full', 'pruned', 'unknown'] as const, (row) => row.kind, {
      full: 'var(--ui-info)',
      pruned: 'var(--ui-violet)',
      unknown: 'var(--ui-text-dimmed)',
    })
  )

  const sync = computed(() =>
    groups(
      ['synced', 'behind', 'forked', 'unknown'] as const,
      (row) => (row.forked ? 'forked' : row.sync),
      {
        synced: 'var(--ui-success)',
        behind: 'var(--ui-warning)',
        forked: 'var(--ui-error)',
        unknown: 'var(--ui-text-dimmed)',
      }
    )
  )

  return { t, kinds, sync }
}
