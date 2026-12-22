import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { setLocale } from '../i18n'
import { createMockSdk } from '../testing/mock'
import { useSessionStore } from '../stores/session'
import { dismissAll, toasts } from '../ui/toast'
import { LEGAL_DOCS, useOpenDoc } from './docs'

beforeEach(async () => {
  setActivePinia(createPinia())
  dismissAll()
  await setLocale('ru')
  const session = useSessionStore()
  session.sdk = createMockSdk()
  session.appinfo = {
    application: { id: 'barteron.pocketnet.app', scope: 'https://barteron.club/' },
  }
})
it('keeps all legal links at the root even from a nested page', async () => {
  const open = vi.spyOn(useSessionStore().sdk!, 'openExternalLink')
  for (const doc of LEGAL_DOCS) {
    await useOpenDoc()(doc.file)
    expect(open).toHaveBeenLastCalledWith('https://barteron.club/docs/ru-RU/' + doc.file)
  }
  expect(toasts.items).toHaveLength(0)
})
it('shows a visible error if the host declines or the filename is unknown', async () => {
  const open = vi
    .spyOn(useSessionStore().sdk!, 'openExternalLink')
    .mockRejectedValue(new Error('cancel'))
  await useOpenDoc()(LEGAL_DOCS[0].file)
  await useOpenDoc()('../other')
  expect(open).toHaveBeenCalledOnce()
  expect(toasts.items).toHaveLength(2)
  expect(toasts.items[0]?.kind).toBe('error')
})
