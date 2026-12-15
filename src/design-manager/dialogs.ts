import type { AppContext } from 'vue'
import { installDialogs } from '@/services/dialogs'
import { createDialogs } from './shell'

export function installDesignDialogs(context: AppContext): void {
  installDialogs(createDialogs(context))
}
