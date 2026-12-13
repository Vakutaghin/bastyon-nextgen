import { randomUUID } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import type { TestSession } from './support/audio-call-probe'

// E2E_CALLS_HOMESERVER points directly at a disposable, registration-enabled
// Synapse on loopback. E2E_CALLS_TURN=1 also exercises its configured TURN.
const server = process.env.E2E_CALLS_HOMESERVER
test.skip(!server, 'requires a local Synapse for disposable test accounts')
test.use({
  trace: 'off',
})

async function register(password = randomUUID()): Promise<TestSession> {
  const url = new URL(server!)
  if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost')
    throw Error('Test requires a loopback homeserver')
  const response = await fetch(new URL('/_matrix/client/v3/register', url), {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: randomUUID().replaceAll('-', ''),
      password,
      auth: { type: 'm.login.dummy' },
    }),
  })
  expect(response.status).toBe(200)
  return response.json()
}

async function start(page: Page, session: TestSession, relay: boolean, peerBundle?: string) {
  await page.route('**/call-probe.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Call test</title>' })
  )
  await page.goto('/call-probe.html')
  // WebKit can play the test oscillator through the host speakers. Silence
  // the remote player and ringtone before playback, keeping real media and RTP.
  if (process.env.E2E_CALLS_SOUND !== '1') {
    await page.evaluate(() => {
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        this.muted = true
        this.volume = 0
        return play.call(this)
      }
    })
  }
  if (page.context().browser()?.browserType().name() === 'webkit') {
    // Playwright cannot grant WebKit microphone access. Supply only the input
    // track. ICE, RTP, TURN, the remote audio element and Matrix remain real.
    await page.evaluate(() => {
      const devices = navigator.mediaDevices
      Object.defineProperty(navigator, 'mediaDevices', { value: devices })
      devices.enumerateDevices = async () => [
        {
          kind: 'audioinput',
          deviceId: 'test-microphone',
          groupId: 'test',
          label: 'Test microphone',
          toJSON: () => ({}),
        },
      ]
      const audio = new AudioContext()
      const tone = audio.createOscillator()
      tone.start()
      devices.getUserMedia = async () => {
        const dest = audio.createMediaStreamDestination()
        tone.connect(dest)
        void audio.resume()
        return dest.stream
      }
    })
  }
  if (peerBundle) {
    await page.addScriptTag({ path: peerBundle })
    const loaded = await page.evaluate(
      () =>
        typeof (window as Window & { callProbeSDK?: { createClient?: unknown } }).callProbeSDK
          ?.createClient === 'function'
    )
    expect(loaded, 'reference SDK loaded').toBe(true)
  }
  const probe = await page.evaluateHandle(
    async ({ server, session, relay }) => {
      const { callProbe } = await import('/e2e/support/audio-call-probe.ts')
      return callProbe(server, session, relay) as ReturnType<
        typeof import('./support/audio-call-probe').callProbe
      >
    },
    { server, session, relay }
  )
  await expect.poll(() => probe.evaluate((p) => p.ready()), { timeout: 20_000 }).toBe(true)
  if (relay) await expect.poll(() => probe.evaluate((p) => p.turnReady())).toBe(true)
  return probe
}

for (const mode of ['automatic', 'turn'] as const) {
  test(`Nextgen audio over ${mode}`, async ({ browser, browserName, baseURL }) => {
    test.skip(
      mode === 'turn' && !process.env.E2E_CALLS_TURN,
      'requires TURN on the local homeserver'
    )
    test.setTimeout(90_000)
    const alice = await register()
    const bob = await register()
    const permissions = browserName === 'chromium' ? ['local-network-access', 'microphone'] : []
    const contexts = await Promise.all([
      browser.newContext({ baseURL, permissions }),
      browser.newContext({ baseURL, permissions }),
    ])
    try {
      const [a, b] = await Promise.all([
        start(await contexts[0].newPage(), alice, mode === 'turn'),
        start(await contexts[1].newPage(), bob, mode === 'turn', process.env.E2E_CALLS_PEER_SDK),
      ])
      const room = await a.evaluate((p, id) => p.create(id), bob.user_id)
      if (!room) throw Error('Direct room was not created')
      await expect.poll(() => b.evaluate((p, room) => p.invited(room), room)).toBe(true)
      await b.evaluate((p, room) => p.join(room), room)
      const peerPermission = () =>
        a.evaluate((p, { room, user }) => p.permission(room, user), { room, user: bob.user_id })
      const peerResponse = () =>
        a.evaluate((p, { room, user }) => p.accessEvent(room, user), { room, user: bob.user_id })
      expect(await peerPermission()).toBeNull()
      // A real Matrix invite must reach the recipient without allocating even one PC.
      const before = await a.evaluate((p) => p.connections())
      const firstInvite = await b.evaluate((p, room) => p.testInvite(room), room)
      await expect
        .poll(() => a.evaluate((p, id) => p.observedInvite(id), firstInvite.event_id))
        .toBe(true)
      await b.evaluate((p, room) => p.request(room), room)
      await expect.poll(peerPermission).toBe(true)
      expect(await a.evaluate((p) => p.connections())).toBe(before)
      await b.evaluate((p, room) => p.revoke(room), room)
      await expect.poll(peerPermission).toBe(false)
      await expect.poll(() => a.evaluate((p, room) => p.accessAction(room), room)).toBe('request')
      await a.evaluate((p, room) => p.consent(room, 'request'), room)
      await expect
        .poll(() =>
          b.evaluate((p, { room, user }) => p.permission(room, user), { room, user: alice.user_id })
        )
        .toBe(true)
      await expect
        .poll(() =>
          b.evaluate((p, { room, user }) => p.accessEvent(room, user), {
            room,
            user: alice.user_id,
          })
        )
        .toBeNull()
      await b.evaluate((p, room) => p.consent(room, 'decline'), room)
      await expect.poll(peerResponse).toBe(false)
      await expect.poll(peerPermission).toBe(false)
      await expect.poll(() => a.evaluate((p, room) => p.accessAction(room), room)).toBe('request')
      await a.evaluate((p, room) => p.consent(room, 'request'), room)
      await expect
        .poll(() =>
          b.evaluate((p, { room, id }) => p.accessEvent(room, id), { room, id: alice.user_id })
        )
        .toBeNull()
      await b.evaluate((p, room) => p.consent(room, 'allow'), room)
      await expect.poll(peerResponse).toBe(true)
      await expect.poll(peerPermission).toBe(true)
      if (mode === 'automatic' && !process.env.E2E_CALLS_PEER_SDK) {
        const count = await a.evaluate((p) => p.connections())
        await a.evaluate((p) => p.delayIncomingTurn())
        await b.evaluate((p, room) => p.dial(room), room)
        await expect.poll(() => a.evaluate((p) => p.waitingForTurn())).toBe(true)
        await a.evaluate((p) => p.tor(true))
        await a.evaluate((p) => p.releaseTurn())
        await expect.poll(() => a.evaluate((p) => p.state())).toBe('ended')
        // An inadmissible invite may still be answered on another device.
        await b.evaluate((p) => p.hangup())
        await expect.poll(() => b.evaluate((p) => p.closed())).toBe(true)
        expect(await a.evaluate((p) => p.connections())).toBe(count)
        await a.evaluate((p) => p.tor(false))
        await a.evaluate((p) => p.delayMic())
        await a.evaluate((p, room) => p.dial(room), room)
        await expect.poll(() => a.evaluate((p) => p.micTrack())).toBe('live')
        await a.evaluate((p) => p.tor(true))
        await a.evaluate((p) => p.releaseMic())
        await expect.poll(() => a.evaluate((p) => p.micTrack())).toBe('ended')
        expect(await a.evaluate((p) => p.connections())).toBe(count)
        await a.evaluate((p) => p.tor(false))
      }
      for (const [caller, callee] of [
        [a, b],
        [b, a],
      ] as const) {
        await caller.evaluate((p, room) => p.dial(room), room)
        await expect
          .poll(() => callee.evaluate((p) => p.state()), { timeout: 20_000 })
          .toBe('ringing')
        await callee.evaluate((p) => p.answer())
        await Promise.all(
          [a, b].map(async (peer) => {
            await expect
              .poll(() => peer.evaluate((p) => p.state()), { timeout: 25_000 })
              .toBe('connected')
            const first = await peer.evaluate((p) => p.sample())
            await expect
              .poll(
                async () => {
                  const { routes, sent, received, selected } = await peer.evaluate((p) =>
                    p.sample()
                  )
                  return {
                    routeMatchesPair:
                      selected !== null &&
                      routes.sending.kind === selected &&
                      routes.receiving.kind === selected,
                    matchesMode:
                      mode === 'turn'
                        ? selected === 'turn'
                        : browserName === 'webkit' || selected === 'direct',
                    sendingPackets: sent > first.sent,
                    receivingPackets: received > first.received,
                    relayPolicyHonored:
                      mode !== 'turn' ||
                      (routes.sending.local === 'relay' && routes.sending.remote === 'relay'),
                  }
                },
                { timeout: 12_000 }
              )
              .toEqual({
                routeMatchesPair: true,
                matchesMode: true,
                sendingPackets: true,
                receivingPackets: true,
                relayPolicyHonored: true,
              })
          })
        )
        await a.evaluate((p) => p.leaveView())
        const selected = await a.evaluate(async (p) => (await p.sample()).selected)
        expect(selected).toMatch(/^(direct|turn)$/)
        test
          .info()
          .annotations.push({ type: 'selected-audio-route', description: String(selected) })
        await expect.poll(() => a.evaluate((p) => p.liveRoute())).toBe(selected)
        await expect.poll(() => a.evaluate((p) => p.player())).toBe(true)
        if (process.env.E2E_CALLS_SOUND !== '1')
          expect(await a.evaluate((p) => p.playerMuted())).toBe(true)
        await expect.poll(() => a.evaluate((p) => p.receivedPackets() ?? 0)).toBeGreaterThan(0)
        if (
          mode === 'turn' &&
          caller === a &&
          browserName === 'chromium' &&
          !process.env.E2E_CALLS_PEER_SDK
        ) {
          // Exercise real renegotiation without changing the test host's network.
          for (const peer of [a, b]) await peer.evaluate((p) => p.allowDirect())
          const outage = process.env.E2E_CALLS_OUTAGE_DIR
          if (outage) {
            writeFileSync(join(outage, 'pause'), '', { flag: 'wx' })
            await expect
              .poll(() => a.evaluate((p) => p.phase()), { timeout: 20_000, intervals: [100] })
              .toBe('recovering')
            expect(await a.evaluate((p) => p.liveRoute())).toBeUndefined()
          } else await a.evaluate((p) => p.restartIce())
          for (const peer of [a, b]) {
            await expect
              .poll(() => peer.evaluate(async (p) => (await p.sample()).selected), {
                timeout: 15_000,
              })
              .toBe('direct')
            await expect.poll(() => peer.evaluate((p) => p.liveRoute())).toBe('direct')
            expect(await peer.evaluate((p) => p.routeChanges())).toEqual(['turn', 'direct'])
            const first = await peer.evaluate((p) => p.sample())
            await expect
              .poll(() => peer.evaluate(async (p) => (await p.sample()).received))
              .toBeGreaterThan(first.received)
          }
          if (outage) {
            writeFileSync(join(outage, 'resume'), '', { flag: 'wx' })
            await expect.poll(() => existsSync(join(outage, 'resumed'))).toBe(true)
          }
        }
        await a.evaluate((p) => p.mute())
        await expect.poll(() => a.evaluate((p) => p.muted())).toBe(true)
        if (caller === b) await a.evaluate((p) => p.tor(true))
        else await caller.evaluate((p) => p.hangup())
        for (const peer of [a, b])
          await expect.poll(() => peer.evaluate((p) => p.closed())).toBe(true)
        const id = await a.evaluate((p) => p.callId())
        expect(await a.evaluate((p, { room, id }) => p.historyCount(room, id!), { room, id })).toBe(
          1
        )
      }
      const total = await a.evaluate((p) => p.connections())
      const torInvite = await b.evaluate((p, room) => p.testInvite(room), room)
      await expect
        .poll(() => a.evaluate((p, id) => p.observedInvite(id), torInvite.event_id))
        .toBe(true)
      await b.evaluate((p, room) => p.revoke(room), room)
      await expect.poll(peerPermission).toBe(false)
      expect(await a.evaluate((p) => p.connections())).toBe(total)
      await Promise.all([a, b].map((peer) => peer.evaluate((p) => p.stop())))
    } finally {
      await Promise.all(contexts.map((context) => context.close()))
    }
  })
}

test('answer on one device stops ringing on the other', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(!!process.env.E2E_CALLS_PEER_SDK, 'Nextgen devices only')
  test.setTimeout(90_000)
  const alice = await register()
  const password = randomUUID()
  const bob = await register(password)
  const login = await fetch(new URL('/_matrix/client/v3/login', server!), {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: bob.user_id },
      password,
    }),
  })
  expect(login.status).toBe(200)
  const second: TestSession = await login.json()
  expect(second.user_id).toBe(bob.user_id)
  expect(second.device_id).not.toBe(bob.device_id)
  const permissions = browserName === 'chromium' ? ['local-network-access', 'microphone'] : []
  const sessions = [alice, bob, second]
  const contexts = await Promise.all(
    sessions.map(() => browser.newContext({ baseURL, permissions }))
  )
  try {
    const peers = await Promise.all(
      contexts.map(async (ctx, i) => start(await ctx.newPage(), sessions[i], false))
    )
    const [a, b, other] = peers
    const room = await a.evaluate((p, id) => p.create(id), bob.user_id)
    if (!room) throw Error('Direct room was not created')
    await expect.poll(() => b.evaluate((p, id) => p.invited(id), room)).toBe(true)
    await b.evaluate((p, id) => p.join(id), room)
    await expect.poll(() => a.evaluate((p, id) => p.accessAction(id), room)).toBe('request')
    await a.evaluate((p, id) => p.consent(id, 'request'), room)
    await expect.poll(() => b.evaluate((p, id) => p.accessAction(id), room)).toBe('allow')
    await b.evaluate((p, id) => p.consent(id, 'allow'), room)
    for (const peer of peers)
      await expect.poll(() => peer.evaluate((p, id) => p.accessAction(id), room)).toBe('dial')

    for (const action of ['cancel', 'decline', 'answer'] as const) {
      await a.evaluate((p, id) => p.dial(id), room)
      for (const peer of [b, other])
        await expect
          .poll(() => peer.evaluate((p) => p.state()), { timeout: 15_000 })
          .toBe('ringing')
      const id = await a.evaluate((p) => p.callId())
      expect(id).toBeTruthy()
      if (action === 'cancel') await a.evaluate((p) => p.hangup())
      else if (action === 'decline') await b.evaluate((p) => p.decline())
      else {
        await b.evaluate((p) => p.answer())
        await expect.poll(() => other.evaluate((p) => p.notice())).toBe('elsewhere')
        await expect.poll(() => other.evaluate((p) => p.closed())).toBe(true)
        expect(await other.evaluate((p) => p.visible())).toBe(false)
        for (const peer of [a, b]) {
          await expect
            .poll(() => peer.evaluate((p) => p.state()), { timeout: 20_000 })
            .toBe('connected')
          await expect
            .poll(() => peer.evaluate(async (p) => (await p.sample()).received))
            .toBeGreaterThan(0)
        }
        await b.evaluate((p) => p.hangup())
      }
      for (const peer of peers) {
        await expect.poll(() => peer.evaluate((p) => p.closed())).toBe(true)
        await expect
          .poll(() => peer.evaluate((p, { room, id }) => p.historyCount(room, id!), { room, id }))
          .toBe(1)
      }
    }
    await Promise.all(peers.map((peer) => peer.evaluate((p) => p.stop())))
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
})
