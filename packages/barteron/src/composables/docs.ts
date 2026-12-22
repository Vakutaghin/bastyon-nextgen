import { useMarketI18n as useI18n } from '../i18n'
import { useSessionStore } from '../stores/session'
import { showToast } from '../ui/toast'

/** The old app's legal documents, same paths (`/docs/ru-RU/…`); Russian only, as before. */
export const LEGAL_DOCS = [
  { key: 'agreement', file: 'UserAgreement.pdf' },
  { key: 'privacy', file: 'PersonalDataProcessingPolicy.pdf' },
  { key: 'contract', file: 'BarterAgreementDraft.docx' },
] as const

/** Opens a document from where the app is served (barteron.club inside Bastyon). */
export function useOpenDoc() {
  const session = useSessionStore()
  const { t } = useI18n()
  return async (file: string) => {
    try {
      if (
        !session.sdk ||
        navigator.onLine === false ||
        !LEGAL_DOCS.some((doc) => doc.file === file)
      )
        throw new Error('document_unavailable')
      const scope = session.appinfo?.application?.scope
      const site = scope
        ? new URL(scope.includes('://') ? scope : 'https://' + scope)
        : window.location
      await session.sdk.openExternalLink(site.origin + '/docs/ru-RU/' + file)
    } catch {
      showToast(t('legal.openFailed'), { kind: 'error' })
    }
  }
}
