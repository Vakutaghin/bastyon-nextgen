import { expect, type Page } from '@playwright/test'
import type { RnsBridge } from './mock-mesh'

export async function checkUntrustedLxmf(page: Page, rns: RnsBridge, from: string) {
  const event = {
    kind: 'message',
    from,
    method: 'direct',
    title: '',
    timestamp: 1790000000,
    signed: false,
  }
  rns.emit({ ...event, id: 'invalid', signature: 'invalid', content: 'Invalid signature' })
  rns.emit({ ...event, id: 'legacy', content: 'Legacy false' })
  rns.emit({ ...event, id: 'unknown', signature: 'unknown', content: 'Unknown signature' })
  await expect
    .poll(() =>
      page.evaluate(async () => {
        type Mesh = {
          dialogs: { id: string; unverified?: boolean }[]
          exportMessages: (id: string) => Promise<{ text: string }[]>
        }
        const root = document.querySelector('#app') as unknown as {
          __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Mesh> } } } }
        }
        const chat = root.__vue_app__.config.globalProperties.$pinia._s.get('mesh-chat')!
        return Promise.all(
          chat.dialogs.map(async (d) => ({
            separate: !!d.unverified,
            texts: (await chat.exportMessages(d.id))
              .map((m) => m.text)
              .filter((t) =>
                ['Unknown signature', 'Invalid signature', 'Legacy false'].includes(t)
              ),
          }))
        ).then((list) => list.filter((d) => d.texts.length))
      })
    )
    .toEqual([{ separate: true, texts: ['Unknown signature'] }])
}

export async function checkRadioKeyChange(page: Page, input: ReturnType<Page['getByPlaceholder']>) {
  await input.fill('Черновик')
  await page.evaluate(async () => {
    type Mesh = {
      dialogs: { selfKey: string; network: string; kind: string }[]
      syncMeshtasticPeers: (id: string, peer: () => unknown, channels: never[]) => Promise<void>
    }
    const root = document.querySelector('#app') as unknown as {
      __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Mesh> } } } }
    }
    const chat = root.__vue_app__.config.globalProperties.$pinia._s.get('mesh-chat')!
    const d = chat.dialogs.find((d) => d.network === 'meshtastic' && d.kind === 'direct')!
    await chat.syncMeshtasticPeers(
      d.selfKey,
      () => ({ name: 'Other', publicKey: 'ae'.repeat(32) }),
      []
    )
  })
  await page.getByText('Ключ Meshtastic изменился. Отправка приостановлена.').click()
  await expect(page.getByText('AEAEAEAE '.repeat(8).trim())).toBeVisible()
  await expect(page.getByRole('button', { name: 'Я сверил ключи. Принять новый' })).toBeVisible()
  await input.press('Enter')
  await expect(input).toHaveValue('Черновик')
  await page.getByRole('button', { name: 'Оставить сохраненный ключ' }).click()
  await expect(page.getByText('Ключ Meshtastic изменился. Отправка приостановлена.')).toBeHidden()
  await expect(input).toHaveValue('Черновик')
}
