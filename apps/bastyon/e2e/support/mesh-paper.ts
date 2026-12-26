import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import QRCode from 'qrcode'
import type { RnsBridge } from './mock-mesh'

export async function checkPaperQr(page: Page, rns: RnsBridge) {
  const sample = process.env.RNS_TEST_QR
  const uri = sample
    ? readFileSync(sample + '.txt', 'utf8')
    : 'lxm://' + Buffer.alloc(240, 254).toString('base64url')
  const buffer = sample
    ? readFileSync(sample + '.png')
    : await QRCode.toBuffer(uri, { margin: 1, scale: 8 })
  const previous = [...rns.ingested]
  const scan = page.getByRole('button', { name: 'Сканировать QR' })
  const file = page.locator('input[type=file][accept="image/*"]').last()
  await scan.click()
  await file.setInputFiles({
    name: 'other.png',
    mimeType: 'image/png',
    buffer: await QRCode.toBuffer('https://example.invalid'),
  })
  await expect(page.getByText('Это не бумажное сообщение LXMF.').first()).toBeVisible()
  expect(rns.ingested).toEqual(previous)
  await scan.click()
  await file.setInputFiles({ name: 'paper.png', mimeType: 'image/png', buffer })
  await expect.poll(() => rns.ingested).toEqual([...previous, uri])
}
