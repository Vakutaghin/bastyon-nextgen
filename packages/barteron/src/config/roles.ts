import { extensions } from './extensions'
import { BASTYON_APP_URL } from './links'
// Copied as is from the old app. Main-net addresses start with P and test-net
// ones with T, so one list serves both networks.

/** Safe deal guarantors: barteron.gui src/js/safeDealSettings.js, `validatorAddresses`. */
export const GUARANTORS: readonly string[] = [
  'PMdhZ1gvZXAXmQ6z5ghHz86arfXorxNYgX',
  'PPbNqCweFnTePQyXWR21B9jXWCiDJa2yYu',
  'PMkhdDuCM3k8xLRDBUnmBDcUMWjhfPbWbE',
  'TVABvVQKn6MaqXziDaUjW5afg9EcGdGQuX',
  'THC9eiAxFEA9TFv8jLCsoDuLNsa2gCmw6V',
  'TJmXy5Q4jgR6QzB7qmncFoURmVMBB95aL6',
  'TWEE5wJDL2EjR6iryH5mTyebDZWRbPZ733',
]

/** Guarantor fee when the profile does not set one, percent. */
export const DEFAULT_GUARANTOR_FEE_PERCENT = 5

/** Rating moderators: barteron.gui src/js/supportSettings.js, `moderatorAddresses`. */
export const MODERATORS: readonly string[] = [
  'PMdhZ1gvZXAXmQ6z5ghHz86arfXorxNYgX',
  'PXYhCbTwPaUHrP6spJM5NY84TBpLQJtZi5',
  'TVABvVQKn6MaqXziDaUjW5afg9EcGdGQuX',
  'THC9eiAxFEA9TFv8jLCsoDuLNsa2gCmw6V',
  'TJmXy5Q4jgR6QzB7qmncFoURmVMBB95aL6',
  'TWEE5wJDL2EjR6iryH5mTyebDZWRbPZ733',
]

/** Referral programme terms (old `sdk.referralProgramInfoURL`). */
export const REFERRAL_TERMS_URL = 'https://barteron.bastyon.com/#prom-part'

/** Link a referral shares: Barteron in Bastyon with the inviter (old referral dialog). */
export const referralLink = (address: string): string => `${BASTYON_APP_URL}&ref=${address}`

/** Where to get the Bastyon apps (old `appsLink`). */
export const BASTYON_APPS_URL = 'https://bastyon.com/applications'

export const SUPPORT_EMAIL = 'support@bastyon.com'

/** Every guarantor address, for the list a buyer picks from. */
export const guarantorAddresses = (): string[] => [
  ...GUARANTORS,
  ...(extensions.roles?.guarantors ?? []),
]

/** Every moderator address: a request goes to one of those on duty. */
export const moderatorAddresses = (): string[] => [
  ...MODERATORS,
  ...(extensions.roles?.moderators ?? []),
]

/** Can hold payment in safe deals; their fee and availability live in the Barteron profile. */
export function isGuarantor(address: string | null | undefined): boolean {
  return !!address && guarantorAddresses().includes(address)
}

/** Decides on requests for low scores. */
export function isModerator(address: string | null | undefined): boolean {
  return !!address && moderatorAddresses().includes(address)
}

/** Addresses of the other moderators, for «is anyone else on duty». */
export const otherModerators = (address: string): string[] =>
  moderatorAddresses().filter((m) => m !== address)
