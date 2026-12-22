import { t } from '@/i18n'
import { copyText } from '@/helpers/common/clipboard'
import { appToast } from '@/services/toast/app-toast'

export async function copyMatrixDiagnostic(detail: string): Promise<void> {
  if (await copyText(detail)) appToast.success({ message: t('messenger.supportReport.copied') })
  else appToast.error({ message: t('messenger.supportReport.copyFailed') })
}
