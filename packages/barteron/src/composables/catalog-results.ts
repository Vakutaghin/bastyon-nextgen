import { computed } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { useAccount, useCategories } from '../api/queries'
import { catalogRequest, parseFilters } from '../models/filters'
import { useCatalogPrefsStore } from '../stores/catalog-prefs'
import { useLocationStore } from '../stores/location'
import { useSessionStore } from '../stores/session'
import { useCatalogList } from './catalog-list'
import { categoryParam } from './catalog-nav'

const PAGE_SIZE = 12

/** The list and the offer pager must use the same query key, order and local filters. */
export function useCatalogResults(
  source: () => Pick<RouteLocationNormalizedLoaded, 'params' | 'query'>
) {
  const session = useSessionStore()
  const location = useLocationStore()
  const prefs = useCatalogPrefsStore()
  const categories = useCategories()
  const account = useAccount(() => session.address)
  const category = computed(() => categoryParam(source().params.id))
  const filters = computed(() => parseFilters(source().query))
  const tree = computed(() => categories.tree.value)
  const myListTags = computed(() => account.data.value?.tags ?? [])

  const request = computed(() =>
    tree.value
      ? catalogRequest({
          category: category.value,
          filters: filters.value,
          tree: tree.value,
          location: location.feedLocation,
          order: prefs.order,
          pageSize: PAGE_SIZE,
          myListTags: myListTags.value,
        })
      : null
  )
  const list = useCatalogList(request, filters, {
    region: location.includes,
    failed: () => categories.error.value,
    retryPrepare: categories.retry,
  })

  return { category, filters, categories, tree, location, prefs, myListTags, list }
}
