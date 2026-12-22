import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { copyText } from '@/helpers/common/clipboard'
import { openExternal } from '@/helpers/common/open-external'
export const SUPPORT_EMAIL = 'support@bastyon.com'
export function useMonetization() {
  const { t } = useI18n()
  function writeToTeam(): void {
    void openExternal(`mailto:${SUPPORT_EMAIL}`)
  }

  async function copyEmail(): Promise<void> {
    if (await copyText(SUPPORT_EMAIL)) appToast.success({ message: t('monetization.emailCopied') })
  }

  return { t, writeToTeam, copyEmail }
}
