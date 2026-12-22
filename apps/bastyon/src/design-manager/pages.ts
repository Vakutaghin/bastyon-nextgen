import type { DesignPages, PageLoader } from './contract'
import { pages as orbitPages } from '@/designs/orbit/pages'
import { orbit } from './selection'

interface Registry {
  pages: DesignPages
  devUi?: PageLoader
}
const [classic] = Object.values(
  import.meta.glob<Registry>('../designs/classic/pages.ts', { eager: true })
)
const registry: Registry | undefined = orbit ? { pages: orbitPages } : classic
if (!registry) throw new Error('Missing design pages')
export const { pages, devUi } = registry
