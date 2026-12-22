import { useQuery } from '@tanstack/vue-query'
import { appFetch } from '@/helpers/api/fetch-strategies'
import { UPDATE_REPO } from '@/helpers/updates/github-release'

const CACHE_KEY = 'bastyon.release-downloads.v1'
const DAY_MS = 24 * 60 * 60 * 1000
const PAGE_SIZE = 100

interface DownloadSnapshot {
  total: number
  updatedAt: number
}

function readSnapshot(): DownloadSnapshot | undefined {
  try {
    const snapshot = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    if (
      Number.isSafeInteger(snapshot?.total) &&
      snapshot.total >= 0 &&
      Number.isSafeInteger(snapshot.updatedAt) &&
      snapshot.updatedAt > 0 &&
      snapshot.updatedAt <= Date.now()
    )
      return { total: snapshot.total, updatedAt: snapshot.updatedAt }
  } catch {
    // Storage may be unavailable or contain an incomplete entry.
  }
}

async function loadDownloads(): Promise<DownloadSnapshot> {
  const cached = readSnapshot()
  if (cached && Date.now() - cached.updatedAt < DAY_MS) return cached

  const seen = new Set<number>()
  let total = 0
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=${PAGE_SIZE}&page=${page}`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 30_000)
    let releases
    try {
      const response = await appFetch(url, {
        headers: { Accept: 'application/vnd.github+json' },
        credentials: 'omit',
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(`GitHub releases: HTTP ${response.status}`)
      releases = await response.json()
    } finally {
      clearTimeout(timer)
    }
    if (!Array.isArray(releases)) throw new Error('Invalid GitHub releases')
    for (const release of releases) {
      if (!Array.isArray(release?.assets)) throw new Error('Invalid GitHub release assets')
      for (const asset of release.assets) {
        if (
          !Number.isSafeInteger(asset?.id) ||
          !Number.isSafeInteger(asset.download_count) ||
          asset.download_count < 0
        )
          throw new Error('Invalid GitHub asset download count')
        // A new release published mid-refresh can shift an asset onto the next page.
        if (seen.has(asset.id)) continue
        seen.add(asset.id)
        total += asset.download_count
      }
    }
    if (releases.length < PAGE_SIZE) break
  }
  const snapshot = { total, updatedAt: Date.now() }
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(snapshot))
  } catch {
    // Vue Query still keeps the result in memory.
  }
  return snapshot
}

export function useReleaseDownloads() {
  const cached = readSnapshot()
  return useQuery({
    queryKey: ['release-downloads', UPDATE_REPO],
    queryFn: loadDownloads,
    initialData: cached,
    initialDataUpdatedAt: cached?.updatedAt,
    staleTime: DAY_MS,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: ({ state }) => {
      const remaining = (state.data?.updatedAt ?? 0) + DAY_MS - Date.now()
      return remaining > 0 ? remaining : DAY_MS
    },
  })
}
