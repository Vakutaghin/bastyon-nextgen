import { h } from 'vue'
import { dialogs } from '@/services/dialogs'
import { PermissionResolver } from '@/mini-apps/core/permission-resolver'
import { isKnownPermission, type PermissionId } from '@/mini-apps/types/permissions'
import { t } from '@/i18n'

/** Максимум символов подписываемой строки в промпте — длинное режем. */
const PROMPT_DETAIL_MAX = 300

/** Подписываемый текст или сайт, который откроет сервис. */
function promptDetail(permission: PermissionId, extra: unknown): string {
  if (permission === 'externallink') {
    // openExternalLink передает проверенный SafeUrl. При запросе права
    // заранее адреса нет. Не раскрываем параметры, путь и фрагмент ссылки.
    const url = (extra as { url?: unknown } | undefined)?.url
    if (typeof url !== 'string') return ''
    const target = new URL(url)
    return target.protocol === 'mailto:' ? 'mailto:' + target.pathname : target.origin
  }
  if (permission !== 'sign') return ''
  const payload = extra as { string?: unknown } | undefined
  const text = typeof payload?.string === 'string' ? payload.string.trim() : ''
  if (!text) return ''
  const shown = text.length > PROMPT_DETAIL_MAX ? `${text.slice(0, PROMPT_DETAIL_MAX)}…` : text
  return t('appMsg.permission.signPayload', { text: shown })
}

export const userPermissions = new PermissionResolver({
  promptUser: ({ app, permission, extra, signal }) => {
    // Описание есть у каждого известного permission: `appMsg.permission.<id>.*`.
    const hasMeta = isKnownPermission(permission)
    const title = hasMeta
      ? t('appMsg.permission.promptTitle', {
          app: app.manifest.name,
          name: t(`appMsg.permission.${permission}.name`),
        })
      : t('appMsg.permission.promptTitleRaw', { app: app.manifest.name, permission })
    const description = hasMeta
      ? t(`appMsg.permission.${permission}.description`)
      : t('appMsg.permission.promptFallback', { permission })
    const detail = promptDetail(permission, extra)
    return new Promise<'granted' | 'denied'>((resolve) => {
      const modal = dialogs.confirm({
        title,
        // Два блока, а не строка с переводом строки: ant рендерит content
        // как HTML, `\n` в нём схлопывается.
        content: detail ? h('div', [h('div', description), h('div', detail)]) : description,
        okText: t('appMsg.permission.allow'),
        cancelText: t('appMsg.permission.deny'),
        okType: 'primary',
        centered: true,
        onOk: () => resolve('granted'),
        onCancel: () => resolve('denied'),
      })
      // V23: запрос миниаппы уже отвалился (таймаут RPC / закрытый iframe) —
      // убираем модалку, иначе пользователь жмёт «Разрешить» в пустоту.
      signal?.addEventListener('abort', () => modal.destroy(), { once: true })
    })
  },
})
