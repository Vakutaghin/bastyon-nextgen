import type { AppContext, Component } from 'vue'
import type { DesignDialogs } from '@/services/dialog-types'
import { orbit } from './selection'

interface Shell {
  AppLayout: Component
  AppOverlays: Component
  ToastHost: Component
  VaultUnlockModal: Component
  AppLockScreen: Component
  AppLockConfirmModal: Component
  SC_FramedNotice: Component
  SC_FramedLink: Component
  createDialogs: (context: AppContext) => DesignDialogs
}

// Все компоненты защиты готовы до mount. Стили входят только в выбранную оболочку.
// В проверочной копии каталог Classic физически отсутствует.
async function loadShell(): Promise<Shell> {
  if (orbit) return import('@/designs/orbit/shell-client')
  const [classic] = Object.values(import.meta.glob<Shell>('../designs/classic/shell.ts'))
  if (!classic) throw new Error('Missing Classic shell')
  return classic()
}
export const {
  AppLayout,
  AppOverlays,
  ToastHost,
  VaultUnlockModal,
  AppLockScreen,
  AppLockConfirmModal,
  SC_FramedNotice,
  SC_FramedLink,
  createDialogs,
} = await loadShell()
