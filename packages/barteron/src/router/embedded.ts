import { provide, shallowReactive, shallowRef } from 'vue'
import {
  createMemoryHistory,
  loadRouteLocation,
  routeLocationKey,
  routerKey,
  routerViewLocationKey,
  viewDepthKey,
  START_LOCATION,
  type RouteLocationRaw,
  type RouteLocationNormalizedLoaded,
  type Router,
} from 'vue-router'
import { createAppRouter } from './index'

const readOnly = new Set([
  'home',
  'category',
  'categoryMap',
  'nearby',
  'barterItem',
  'profile',
  'about',
  'tips',
  'transfer',
  'notFound',
  'unknown',
])

/** Resolve against the shared table. Only the parent router writes browser history. */
export function useMarketNavigation(host: Router, prefix: string, signedIn = false) {
  const matcher = createAppRouter(createMemoryHistory())
  const currentRoute = shallowRef<RouteLocationNormalizedLoaded>(START_LOCATION)
  const resolve = (to: RouteLocationRaw) => {
    const resolved = matcher.resolve(to, currentRoute.value)
    const path = prefix + (resolved.fullPath === '/' ? '' : resolved.fullPath)
    return { ...resolved, href: host.resolve(path).href }
  }
  const destination = (to: RouteLocationRaw) => {
    const path = resolve(to).fullPath
    return prefix + (path === '/' ? '' : path)
  }
  provide(routerKey, {
    ...matcher,
    currentRoute,
    resolve,
    push: (to) => host.push(destination(to)),
    replace: (to) => host.replace(destination(to)),
    back: () => host.back(),
  })
  const route = {} as RouteLocationNormalizedLoaded
  for (const key of Object.keys(START_LOCATION) as (keyof typeof START_LOCATION)[]) {
    Object.defineProperty(route, key, { enumerable: true, get: () => currentRoute.value[key] })
  }
  provide(routeLocationKey, shallowReactive(route))
  provide(routerViewLocationKey, currentRoute)
  provide(viewDepthKey, 0)

  return async (path: string, active: () => boolean) => {
    const target = matcher.resolve(path.replace(/^\/index\.html(?=[?#]|$)/, '/'))
    // Match reserved forms and deal links before /barter/:id, but never mount
    // screens with write effects or draft storage in a guest visit.
    const privatePage =
      signedIn &&
      [
        'createBarter',
        'draftPreview',
        'exchangeOptions',
        'ThreeSidedSearch',
        'SafeDeal',
        'VotingModeration',
      ].includes(String(target.name))
    if (!privatePage && !readOnly.has(String(target.name))) return false
    const loaded = await loadRouteLocation(target)
    if (active()) currentRoute.value = loaded
    return true
  }
}
