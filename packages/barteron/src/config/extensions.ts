import type { NotifyService } from '../api/notify'
import type { SurveyService } from '../api/survey'
import type { Rates } from '../api/rates'

/** Optional fixtures installed only by the isolated development entry. */
export const extensions: {
  roles?: { guarantors: string[]; moderators: string[]; pickup: (address: string) => boolean }
  services?: {
    notify: () => NotifyService
    survey: () => SurveyService
    delay: () => number | undefined
    rates: () => Rates
  }
} = {}
