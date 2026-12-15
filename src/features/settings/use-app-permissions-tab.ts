import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { usePermissionsStore } from '@/mini-apps/store/permissions-store'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { useFavoriteMiniAppsStore } from '@/mini-apps/store/favorites-store'
import type { PermissionId } from '@/mini-apps/types/permissions'
import type { DialogOptions } from '@/services/dialog-types'
export function useAppPermissionsTab(ask: (options: DialogOptions) => void) {
  const { t, te, locale } = useI18n()
  const permissionsStore = usePermissionsStore()
  const appsStore = useAppsStore()

  onMounted(() => {
    void appsStore.init()
  })

  const apps = computed(() =>
    Object.keys(permissionsStore.grants).map((appId) => {
      const installed = appsStore.byId(appId)
      return {
        appId,
        name: installed?.manifest.name || appId,
        icon: installed?.icon || '',
        grants: permissionsStore.forApp(appId),
        // Удалить можно только то, что пользователь добавил сам (S51).
        canDelete: installed?.source === 'local',
      }
    })
  )

  /** Человекочитаемое имя пермишена; фолбэк на сырой id, если перевода нет. */
  function permLabel(id: PermissionId): string {
    const key = `appMsg.permission.${id}.name`
    return te(key) ? t(key) : id
  }

  function fmtDate(ts: number): string {
    if (!ts) return ''
    return new Date(ts).toLocaleDateString(bcp47(locale.value))
  }

  function revoke(appId: string, permission: PermissionId): void {
    void permissionsStore.revoke(appId, permission)
  }

  function revokeAll(appId: string): void {
    void permissionsStore.revokeAll(appId)
  }

  function askRemove(app: { appId: string; name: string }): void {
    ask({
      title: t('miniapps.deleteConfirmTitle', { name: app.name }),
      content: t('miniapps.deleteConfirmContent'),
      okText: t('miniapps.deleteApp'),
      cancelText: t('miniapps.cancel'),
      danger: true,
      centered: true,
      onOk: async () => {
        await appsStore.uninstall(app.appId)
        await useFavoriteMiniAppsStore().remove(app.appId)
      },
    })
  }
  return { t, permissionsStore, apps, permLabel, fmtDate, revoke, revokeAll, askRemove }
}
