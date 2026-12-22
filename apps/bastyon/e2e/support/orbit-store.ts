import type { Page } from '@playwright/test'

export async function patchStore(page: Page, name: string, values: Record<string, unknown>) {
  await page.evaluate(
    ({ name, values }) => {
      const app = document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: {
            globalProperties: { $pinia: { _s: Map<string, { $patch: (value: unknown) => void }> } }
          }
        }
      }
      app.__vue_app__.config.globalProperties.$pinia._s.get(name)!.$patch(values)
    },
    { name, values }
  )
}
