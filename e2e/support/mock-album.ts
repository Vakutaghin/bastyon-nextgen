import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page, Route } from '@playwright/test'
import type { MockNodeData } from './mock-node'
export const ALICE = { address: 'PAmockAlice1111111111111111111111', name: 'tester_alice' }
export const ME = {
  address: 'PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy',
  name: 'tester_me',
  reputation: 500,
}
export const HOST = 'video.e2e.test'
export const MP3 = readFileSync(join(process.cwd(), 'e2e/fixtures/test-audio.mp3'))
export const BOOK = 'a'.repeat(64)
export const part = (n: number) => `peertube://${HOST}/chapter-${n}/audio`

export const book = (count: number): MockNodeData => ({
  profiles: [ALICE, ME],
  posts: [
    {
      txid: BOOK,
      address: ALICE.address,
      message: 'Слушайте по главам',
      caption: 'Моя аудиокнига',
      type: 'audio',
      url: part(1),
      tags: ['аудиокнига'],
      settings: {
        f: '0',
        audios: Array.from({ length: count }, (_, i) => ({
          u: part(i + 1),
          c: `Глава ${i + 1}`,
          d: 2,
        })),
      },
    },
  ],
  comments: [],
})

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

function fulfillAudio(route: Route): Promise<void> {
  const match = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? '')
  const headers = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', ...CORS }
  if (!match) return route.fulfill({ status: 200, body: MP3, headers })
  const start = Number(match[1])
  const end = match[2] ? Math.min(Number(match[2]), MP3.length - 1) : MP3.length - 1
  return route.fulfill({
    status: 206,
    body: MP3.subarray(start, end + 1),
    headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${MP3.length}` },
  })
}

/** Видеосервер, который отдаёт главы; `played` — что у него просили играть. */
export async function useChapters(page: Page): Promise<{ played: string[]; views: string[] }> {
  await page.addInitScript(() => {
    localStorage.setItem('bastyon_locale', 'ru')
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.muted = true
      return play.call(this)
    }
  })
  const state = { played: [] as string[], views: [] as string[] }
  await page.route(
    new RegExp(`/api/peertube/${HOST}/api/v1/videos/(chapter-\\d+)$`),
    (route: Route) => {
      const id = /videos\/(chapter-\d+)/.exec(route.request().url())![1]!
      return route.fulfill({
        json: {
          uuid: id,
          name: id,
          duration: 2,
          streamingPlaylists: [],
          files: [
            {
              fileUrl: `https://${HOST}/static/${id}.mp3`,
              resolution: { id: 0, label: 'Audio' },
            },
          ],
        },
      })
    }
  )
  await page.route(
    new RegExp(`/api/peertube/${HOST}/api/v1/videos/chapter-\\d+/views`),
    (route) => {
      state.views.push(route.request().url())
      return route.fulfill({ status: 204, body: '' })
    }
  )
  await page.route(`https://${HOST}/static/*.mp3`, (route) => {
    const id = /(chapter-\d+)\.mp3/.exec(route.request().url())![1]!
    if (state.played.at(-1) !== id) state.played.push(id)
    return fulfillAudio(route)
  })
  return state
}
