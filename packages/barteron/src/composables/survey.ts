import { marketFetch } from '../runtime/context'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, onBeforeUnmount, ref } from 'vue'
import {
  createSurveyService,
  type SurveyAnswers,
  type SurveyService,
  type SurveyStatus,
} from '../api/survey'
import { banListLoaded, assertAllowed, isBanned, loadBanList } from '../config/ban'
import { extensions } from '../config/extensions'
import type { ConnectMode } from '../contracts'
import type { BarteronHost } from '../contracts'
import { useSessionStore } from '../stores/session'

/** The old app invited after ten minutes in the app (`surveyDisplayInterval`). */
export const SURVEY_DELAY_MS = 600_000

const services = new WeakMap<BarteronHost, SurveyService>()

/** p2p.back for the connected host; the mock keeps statuses in memory. */
export function surveyServiceFor(sdk: BarteronHost, mode: ConnectMode | null): SurveyService {
  const cached = services.get(sdk)
  if (cached) return cached
  let service: SurveyService
  if (extensions.services && mode === 'mock') {
    service = extensions.services.survey()
  } else {
    service = createSurveyService(marketFetch())
  }
  services.set(sdk, service)
  return service
}

/** When the app started: the invitation counts from here, as the old timer did. */
const startedAt = Date.now()

function delay(mode: ConnectMode | null): number {
  const interval = mode === 'mock' ? extensions.services?.delay() : undefined
  return typeof interval === 'number' ? interval : SURVEY_DELAY_MS
}

/**
 * The survey for the signed-in user: whether it was answered, and sending.
 * Banned users never got the survey in the old app.
 */
export function useSurvey() {
  const session = useSessionStore()
  const client = useQueryClient()
  const me = computed(() => session.address)
  const key = computed(() => ['barteron', 'p2p', 'survey', me.value] as const)
  const service = computed(() => (session.sdk ? surveyServiceFor(session.sdk, session.mode) : null))

  // Asked only once the ban list is here: before it, everyone looks allowed.
  void loadBanList().catch(() => undefined)
  const status = useQuery({
    queryKey: key,
    enabled: computed(
      () => !!service.value && !!me.value && banListLoaded() && !isBanned(me.value)
    ),
    staleTime: Infinity,
    retry: false,
    queryFn: () => service.value!.status(me.value!),
  })

  const set = (value: SurveyStatus) => client.setQueryData(key.value, value)

  async function send(answers: SurveyAnswers): Promise<void> {
    if (!service.value || !me.value) throw new Error('not_signed_in')
    const owner = me.value
    const target = service.value
    await assertAllowed(owner)
    if (owner !== me.value || target !== service.value) throw new Error('visit_ended')
    await target.send(owner, answers)
    if (owner === me.value && target === service.value) set('completed')
  }

  /** «×» on the invitation: the old app sent `rejected` and never asked again. */
  function reject(): void {
    if (!service.value || !me.value) return
    set('rejected')
    void service.value.reject(me.value).catch(() => undefined)
  }

  return { me, status, send, reject }
}

/** The home page's invitation: a new survey, after the wait. */
export function useSurveyInvite() {
  const session = useSessionStore()
  const survey = useSurvey()
  const due = ref(false)
  const left = delay(session.mode) - (Date.now() - startedAt)
  if (left <= 0) due.value = true
  else {
    const timer = setTimeout(() => (due.value = true), left)
    onBeforeUnmount(() => clearTimeout(timer))
  }
  const shown = computed(() => due.value && survey.status.data.value === 'new')
  return { shown, reject: survey.reject }
}
