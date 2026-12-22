import type { Router } from 'vue-router'
import { extensions } from '../config/extensions'
import { createMockSurvey } from './mock-survey'
import { createMockNotify } from './mock-notify'
import { MOCK_ADDRESS } from './mock'
import { DEMO_RATES } from './mock-data'
export * from './mock'

export function installFixtures() {
  const moderators = [MOCK_ADDRESS, 'PDemoIyaPetrov'.padEnd(34, '1')]
  extensions.roles = {
    moderators,
    guarantors: [...moderators, 'PDemoMariaV'.padEnd(34, '1')],
    pickup: (address) => /^P(Mock|Demo)/.test(address),
  }
  extensions.services = {
    rates: () => ({ ...DEMO_RATES }),
    delay: () =>
      (window as { __barteronMockSetup?: { surveyDelay?: number } }).__barteronMockSetup
        ?.surveyDelay,
    notify: () => Object.assign(window, { __barteronNotify: createMockNotify() }).__barteronNotify,
    survey: () => Object.assign(window, { __barteronSurvey: createMockSurvey() }).__barteronSurvey,
  }
}

export function installShowcase(router: Router) {
  installFixtures()
  router.addRoute({
    path: '/dev/ui/:sheet(foundations|components|marketplace|data)?',
    name: 'showcase',
    component: () => import('./views/ShowcaseView.vue'),
  })
  router.addRoute({
    path: '/dev/status',
    name: 'status',
    component: () => import('./views/StatusView.vue'),
  })
}
