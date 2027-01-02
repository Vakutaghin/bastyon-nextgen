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
    // The intercepted page bypasses Vite's HTML transform. Load its defines
    // (including __APP_VERSION__) before importing the application modules.
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Call test</title><script type="module" src="/@vite/env"></script>',
    })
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
      if (mode === 'turn' && !process.env.E2E_CALLS_PEER_SDK) {
        const transport = process.env.E2E_CALLS_TURN_TRANSPORT ?? 'udp'
        expect(await a.evaluate((p) => p.probeRelays())).toMatchObject({
          [transport]: { result: 'allocated' },
          tls443: { result: 'notOffered' },
        })
        expect(await a.evaluate((p) => p.activeMic())).toBe(false)
      }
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
        // Switching Tor off can return before Matrix has resumed sync.
        await a.evaluate((p) => p.tor(false))
        await expect.poll(() => a.evaluate((p, id) => p.accessAction(id), room)).toBe('dial')
        await a.evaluate((p) => p.delayMic())
        await a.evaluate((p, room) => p.dial(room), room)
        await expect.poll(() => a.evaluate((p) => p.micTrack())).toBe('live')
        await a.evaluate((p) => p.tor(true))
        await a.evaluate((p) => p.releaseMic())
        await expect.poll(() => a.evaluate((p) => p.micTrack())).toBe('ended')
        expect(await a.evaluate((p) => p.connections())).toBe(count)
        await a.evaluate((p) => p.tor(false))
        await expect.poll(() => a.evaluate((p, id) => p.accessAction(id), room)).toBe('dial')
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
          try {
            if (outage) {
              writeFileSync(join(outage, 'pause'), '', { flag: 'wx' })
              await expect
                .poll(() => a.evaluate((p) => p.phase()), { timeout: 20_000, intervals: [100] })
                .toBe('recovering')
              expect(await a.evaluate((p) => p.liveRoute())).toBeUndefined()
              await a.evaluate((p) => p.mute())
              expect(await a.evaluate((p) => p.muted())).toBe(true)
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
              expect(await a.evaluate((p) => p.muted())).toBe(true)
              await a.evaluate((p) => p.mute())
            }
          } finally {
            if (outage) {
              writeFileSync(join(outage, 'resume'), '', { flag: 'wx' })
              await expect.poll(() => existsSync(join(outage, 'resumed'))).toBe(true)
            }
          }
        }
        await a.evaluate((p) => p.mute())
        await expect.poll(() => a.evaluate((p) => p.muted())).toBe(true)
        await a.evaluate((p) => p.compact())
        expect(await a.evaluate((p) => p.muteLabel())).toBe(true)
        if (caller === b) await a.evaluate((p) => p.tor(true))
        else await caller.evaluate((p) => p.hangup())
        for (const peer of [a, b]) {
          await expect.poll(() => peer.evaluate((p) => p.closed())).toBe(true)
          expect(await peer.evaluate((p) => p.activeMic())).toBe(false)
        }
        const id = await a.evaluate((p) => p.callId())
        expect(await a.evaluate((p, { room, id }) => p.historyCount(room, id!), { room, id })).toBe(
          1
        )
      }
      const total = await a.evaluate((p) => p.connections())
      await a.evaluate((p) => p.switchOnInvite())
      const torInvite = await b.evaluate((p, room) => p.testInvite(room), room)
      await expect
        .poll(() => a.evaluate((p, id) => p.observedInvite(id), torInvite.event_id), {
          timeout: 15000,
        })
        .toBe(true)
      expect(await a.evaluate((p, room) => p.accessAction(room), room)).toBeNull()
      expect(await a.evaluate((p) => p.connections())).toBe(total)
      await a.evaluate((p) => p.tor(false))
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

    for (const action of ['cancel', 'decline', 'answer', 'failed', 'deferred'] as const) {
      if (action === 'deferred') await other.evaluate((p) => p.blocksLoaded(false))
      await a.evaluate((p, id) => p.dial(id), room)
      for (const peer of action === 'deferred' ? [b] : [b, other])
        await expect
          .poll(() => peer.evaluate((p) => p.state()), { timeout: 15_000 })
          .toBe('ringing')
      const id = await a.evaluate((p) => p.callId())
      expect(id).toBeTruthy()
      if (action === 'cancel') await a.evaluate((p) => p.hangup())
      else if (action === 'decline') await b.evaluate((p) => p.decline())
      else {
        if (action === 'failed') {
          await other.evaluate((p) => p.denyMic())
          await other.evaluate((p) => p.answer())
          await expect.poll(() => a.evaluate((p) => p.remote())).toBe('unavailable')
          await other.evaluate((p) => p.releaseMic())
        }
        await b.evaluate((p) => p.answer())
        if (action === 'answer')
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
        if (action === 'deferred') {
          await other.evaluate((p) => p.blocksLoaded(true))
          await expect.poll(() => other.evaluate((p, r) => p.accessAction(r), room)).toBe('dial')
          expect(await other.evaluate((p) => p.visible())).toBe(false)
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

for (const mode of ['recovery', 'caller relay', 'callee relay'] as const) {
  test('Nextgen call faults - ' + mode, async ({ browser, browserName, baseURL }) => {
    test.skip(
      !!process.env.E2E_CALLS_PEER_SDK || !process.env.E2E_CALLS_TURN,
      'local Nextgen pair with TURN only'
    )
    test.setTimeout(90000)
    const permissions = browserName === 'chromium' ? ['local-network-access', 'microphone'] : []
    const sessions = await Promise.all([register(), register()])
    const contexts = await Promise.all(
      sessions.map(() => browser.newContext({ baseURL, permissions }))
    )
    try {
      const [a, b] = await Promise.all([
        start(await contexts[0].newPage(), sessions[0], mode === 'caller relay'),
        start(await contexts[1].newPage(), sessions[1], mode === 'callee relay'),
      ])
      const room = await a.evaluate((p, id) => p.create(id), sessions[1].user_id)
      if (!room) throw Error('Direct room was not created')
      await expect.poll(() => b.evaluate((p, id) => p.invited(id), room)).toBe(true)
      await b.evaluate((p, id) => p.join(id), room)
      await expect.poll(() => a.evaluate((p, id) => p.accessAction(id), room)).toBe('request')
      if (mode === 'recovery') await a.evaluate((p) => p.failPromptOnce())
      await a.evaluate((p, id) => p.consent(id, 'request'), room)
      if (mode === 'recovery') {
        await expect.poll(() => a.evaluate((p) => p.partialConsent())).toBe(true)
        await a.evaluate((p) => p.retryConsent())
      }
      await expect.poll(() => b.evaluate((p, id) => p.accessAction(id), room)).toBe('allow')
      if (mode === 'recovery') await b.evaluate((p) => p.failPromptOnce())
      await b.evaluate((p, id) => p.consent(id, 'allow'), room)
      if (mode === 'recovery') {
        await expect.poll(() => b.evaluate((p) => p.partialConsent())).toBe(true)
        await b.evaluate((p) => p.retryConsent())
        await expect
          .poll(() =>
            a.evaluate((p, { id, user }) => p.accessEvent(id, user), {
              id: room,
              user: sessions[1].user_id,
            })
          )
          .toBe(true)
      }
      for (const peer of [a, b])
        await expect.poll(() => peer.evaluate((p, id) => p.accessAction(id), room)).toBe('dial')
      const ring = async () => {
        await a.evaluate((p, id) => p.dial(id), room)
        await expect.poll(() => b.evaluate((p) => p.state()), { timeout: 15000 }).toBe('ringing')
      }
      if (mode === 'recovery') {
        // A failed local answer must free the mic without rejecting on other devices.
        for (const failure of ['permission', 'answer']) {
          await ring()
          if (failure === 'permission') await b.evaluate((p) => p.denyMic())
          else await b.evaluate((p) => p.failAnswer())
          await b.evaluate((p) => p.answer())
          await expect
            .poll(() => b.evaluate((p) => p.notice()))
            .toBe(failure === 'permission' ? 'micError' : 'failed')
          expect(await b.evaluate((p) => [p.visible(), p.activeMic(), p.closed()])).toEqual([
            false,
            false,
            true,
          ])
          await expect
            .poll(() => a.evaluate((p) => p.remote()), { message: failure })
            .toBe('unavailable')
          await b.evaluate((p) => p.releaseMic())
          if (failure === 'permission') {
            await b.evaluate((p) => p.retry())
            await expect.poll(() => b.evaluate((p) => p.state())).toBe('ringing')
            await b.evaluate((p) => p.answer())
            await expect
              .poll(() => a.evaluate((p) => p.state()), { timeout: 15000 })
              .toBe('connected')
          }
          await a.evaluate((p) => p.hangup())
          await expect.poll(() => a.evaluate((p) => p.closed())).toBe(true)
        }
        await a.evaluate((p) => p.delayOutgoingTurn())
        await a.evaluate((p, id) => p.dial(id), room)
        await expect.poll(() => a.evaluate((p) => p.micTrack())).toBe('live')
        await a.evaluate((p) => p.hangup())
        expect(await a.evaluate((p) => p.micTrack())).toBe('ended')
      } else {
        // Refresh in the same attempt on both peers, including a rotated cache.
        await a.evaluate((p) => p.expireTurn(false))
        await b.evaluate((p) => p.expireTurn(true))
      }
      await ring()
      await b.evaluate((p) => p.answer())
      for (const peer of [a, b]) {
        await expect
          .poll(() => peer.evaluate((p) => p.state()), { timeout: 20000 })
          .toBe('connected')
        if (mode !== 'recovery') expect(await peer.evaluate((p) => p.freshTurn())).toBe(true)
        const initial = await peer.evaluate((p) => p.sample())
        await expect
          .poll(async () => {
            const next = await peer.evaluate((p) => p.sample())
            return next.sent > initial.sent && next.received > initial.received
          })
          .toBe(true)
      }
      const outage = process.env.E2E_CALLS_OUTAGE_DIR
      if (outage) {
        // Ground truth independent of the ICE types reported by the browser.
        // The direct control should keep receiving while either relay leg should stall.
        const suffix = '-' + mode.split(' ')[0]
        const sample = () => Promise.all([a, b].map((peer) => peer.evaluate((p) => p.sample())))
        writeFileSync(join(outage, 'pause' + suffix), '', { flag: 'wx' })
        try {
          await expect.poll(() => existsSync(join(outage, 'paused' + suffix))).toBe(true)
          await new Promise((resolve) => setTimeout(resolve, 450))
          const before = await sample()
          await new Promise((resolve) => setTimeout(resolve, 1500))
          const after = await sample()
          for (const [i, current] of after.entries()) {
            expect(current.sent).toBeGreaterThan(before[i].sent)
            if (mode === 'recovery') expect(current.received).toBeGreaterThan(before[i].received)
            else expect(current.received).toBe(before[i].received)
          }
        } finally {
          writeFileSync(join(outage, 'resume' + suffix), '', { flag: 'wx' })
          await expect.poll(() => existsSync(join(outage, 'resumed' + suffix))).toBe(true)
        }
        const resumed = await sample()
        await expect
          .poll(async () =>
            (await sample()).every((current, i) => current.received > resumed[i].received)
          )
          .toBe(true)
      }
      if (mode === 'recovery') {
        await a.evaluate((p) => p.releaseTurn())
        await a.evaluate((p) => p.delayMetadata())
        await a.evaluate((p) => p.mute())
        const muted = { enabled: false, muted: true, pressed: 'true', capturing: true, lost: false }
        expect(await a.evaluate((p) => p.micStatus())).toMatchObject(muted)
        await a.evaluate((p) => {
          p.failMetadata()
          p.mute()
        })
        await a.evaluate((p) => p.releaseMic())
        await expect
          .poll(() => a.evaluate((p) => p.micStatus()))
          .toMatchObject({ enabled: true, muted: false, pressed: 'false', alert: true })
        await a.evaluate((p) => p.mute())
        await expect
          .poll(() => a.evaluate((p) => p.micStatus()))
          .toMatchObject({ ...muted, alert: true })
        for (const fireEnded of [true, false]) {
          await a.evaluate((p, fire) => p.loseMic(fire), fireEnded)
          await expect
            .poll(() => a.evaluate((p) => p.micStatus()))
            .toMatchObject({ lost: true, capturing: false })
          await a.evaluate((p) => p.restoreMic())
          await expect.poll(() => a.evaluate((p) => p.micStatus())).toMatchObject(muted)
        }
        await a.evaluate((p) => p.mute())
        const before = await b.evaluate(async (p) => (await p.sample()).received)
        await expect
          .poll(() => b.evaluate(async (p) => (await p.sample()).received))
          .toBeGreaterThan(before)
        for (const peer of [a, b]) await peer.evaluate((p) => p.freezeStats())
      } else {
        const [forced, other] = mode === 'caller relay' ? [a, b] : [b, a]
        await expect.poll(() => forced.evaluate((p) => p.liveRoute())).toBe('turn')
        await expect.poll(() => other.evaluate((p) => p.liveRoute())).toMatch(/^(turn|unknown)$/)
      }
      await a.evaluate((p) => p.hangup())
      for (const peer of [a, b]) {
        await expect.poll(() => peer.evaluate((p) => p.closed())).toBe(true)
        expect(await peer.evaluate((p) => p.activeMic())).toBe(false)
      }
    } finally {
      await Promise.all(contexts.map((c) => c.close()))
    }
  })
}

test('Nextgen deferred, busy and simultaneous calls, lost decline and hangup', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(!!process.env.E2E_CALLS_PEER_SDK, 'Nextgen devices only')
  test.setTimeout(100000)
  const sessions = await Promise.all([register(), register(), register()])
  const permissions = browserName === 'chromium' ? ['local-network-access', 'microphone'] : []
  const contexts = await Promise.all(
    sessions.map(() => browser.newContext({ baseURL, permissions }))
  )
  try {
    const [a, b, c] = await Promise.all(
      contexts.map(async (ctx, i) => start(await ctx.newPage(), sessions[i], false))
    )
    const setup = async (peer: typeof a) => {
      const room = await peer.evaluate((p, id) => p.create(id), sessions[1].user_id)
      if (!room) throw Error('No room')
      await expect.poll(() => b.evaluate((p, r) => p.invited(r), room)).toBe(true)
      await b.evaluate((p, r) => p.join(r), room)
      await expect.poll(() => peer.evaluate((p, r) => p.accessAction(r), room)).toBe('request')
      await peer.evaluate((p, r) => p.consent(r, 'request'), room)
      await expect.poll(() => b.evaluate((p, r) => p.rowAction(r), room)).toBe('access')
      await b.evaluate((p, r) => p.consent(r, 'allow'), room)
      for (const who of [peer, b])
        await expect.poll(() => who.evaluate((p, r) => p.accessAction(r), room)).toBe('dial')
      return room
    }
    const room = await setup(a),
      second = await setup(c)
    const dial = () => a.evaluate((p, r) => p.dial(r), room)
    const ringing = () =>
      expect.poll(() => b.evaluate((p) => p.state()), { timeout: 15000 }).toBe('ringing')
    const connected = async () => {
      for (const who of [a, b])
        await expect
          .poll(() => who.evaluate((p) => p.state()), { timeout: 15000 })
          .toBe('connected')
    }
    await b.evaluate((p) => p.blocksLoaded(false))
    await dial()
    await expect.poll(() => a.evaluate((p) => p.state())).toBe('invite_sent')
    await expect.poll(() => b.evaluate((p, r) => p.accessAction(r), room)).toBe('checkBlocks')
    expect(await b.evaluate((p) => p.connections())).toBe(0)
    await b.evaluate((p) => p.recording(true))
    await b.evaluate((p) => p.blocksLoaded(true))
    await ringing()
    expect(await b.evaluate((p) => p.answerBlocked())).toBe(true)
    await b.evaluate((p) => p.recording(false))
    await b.evaluate((p) => p.failEnd(1))
    await b.evaluate((p) => p.decline())
    expect(await b.evaluate((p) => p.closed())).toBe(true)
    await expect.poll(() => a.evaluate((p) => p.notice())).toBe('declined')
    const before = await a.evaluate((p, r) => p.log(r), room)
    await Promise.all([dial(), b.evaluate((p, r) => p.dial(r), room)])
    await connected()
    expect(await b.evaluate((p) => p.callId())).toBe(await a.evaluate((p) => p.callId()))
    expect(await a.evaluate((p, r) => p.log(r), room)).toEqual(before)
    await c.evaluate((p, r) => p.dial(r), second)
    await expect.poll(() => c.evaluate((p) => p.remote())).toBe('busy')
    expect(await b.evaluate((p) => p.waiting())).toBe(true)
    await connected()
    await a.evaluate((p) => p.failEnd(1))
    await a.evaluate((p) => p.hangup())
    await ringing()
    await b.evaluate((p) => p.failEnd(4))
    await b.evaluate((p) => p.decline())
    await expect.poll(() => b.evaluate((p) => p.deliveryFailed()), { timeout: 9000 }).toBe(true)
    expect(await b.evaluate((p) => p.activeMic())).toBe(false)
    await c.evaluate((p) => p.hangup())
    await Promise.all([a, b, c].map((peer) => peer.evaluate((p) => p.stop())))
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()))
  }
})

// E2E_CALLS_FAILOVER=1 bash scripts/test-audio-calls.sh
// All routes are relay-only. A direct local ICE pair would mask a broken fallback.
test('TURN failover keeps the same call through UDP loss and a second relay outage', async ({
  browser,
  baseURL,
}) => {
  const lab = process.env.E2E_CALLS_FAILOVER_DIR
  test.skip(!lab, 'requires three disposable relays')
  test.setTimeout(100000)
  const backups = ['', process.env.E2E_CALLS_BACKUP1!, process.env.E2E_CALLS_BACKUP2!]
  const options = { baseURL, permissions: ['local-network-access', 'microphone'] }
  const contexts = await Promise.all([browser.newContext(options), browser.newContext(options)])
  try {
    const [alice, bob] = await Promise.all([register(), register()])
    const [a, b] = await Promise.all([
      start(await contexts[0].newPage(), alice, true),
      start(await contexts[1].newPage(), bob, true),
    ])
    const room = await a.evaluate((p, id) => p.create(id), bob.user_id)
    if (!room) throw Error('Direct room was not created')
    await expect.poll(() => b.evaluate((p, id) => p.invited(id), room)).toBe(true)
    await b.evaluate((p, id) => p.join(id), room)
    await expect.poll(() => a.evaluate((p, id) => p.accessAction(id), room)).toBe('request')
    await a.evaluate((p, id) => p.consent(id, 'request'), room)
    await expect.poll(() => b.evaluate((p, id) => p.accessAction(id), room)).toBe('allow')
    await b.evaluate((p, id) => p.consent(id, 'allow'), room)
    await expect.poll(() => a.evaluate((p, id) => p.accessAction(id), room)).toBe('dial')
    await a.evaluate((p, id) => p.dial(id), room)
    await expect.poll(() => b.evaluate((p) => p.state())).toBe('ringing')
    await b.evaluate((p) => p.answer())
    const peers = [a, b]
    const id = await a.evaluate((p) => p.callId())
    expect(id).toBeTruthy()
    const relay = (peer: typeof a) => peer.evaluate((p, urls) => p.relayIndex(urls), backups)
    const waitFlow = async (allowed: number[]) => {
      await Promise.all(
        peers.map(async (peer) => {
          await expect
            .poll(async () => allowed.includes(await relay(peer)), { timeout: 24000 })
            .toBe(true)
          const first = await peer.evaluate((p) => p.sample())
          await expect
            .poll(() => peer.evaluate(async (p) => (await p.sample()).received), { timeout: 6000 })
            .toBeGreaterThan(first.received)
          expect(await peer.evaluate((p) => p.callId())).toBe(id)
          expect(await peer.evaluate((p) => p.activeMic())).toBe(true)
        })
      )
    }
    const block = async (index: number) => {
      writeFileSync(join(lab!, 'block-' + index), '', { flag: 'wx' })
      await expect.poll(() => existsSync(join(lab!, 'blocked-' + index))).toBe(true)
    }
    await waitFlow([0])
    await block(0)
    await waitFlow([1, 2])
    const used = await relay(a)
    expect([1, 2]).toContain(used)
    await block(used)
    await waitFlow([used === 1 ? 2 : 1])
    await a.evaluate((p) => p.hangup())
    for (const peer of peers) {
      await expect.poll(() => peer.evaluate((p) => p.closed())).toBe(true)
      expect(await peer.evaluate((p) => p.activeMic())).toBe(false)
      await peer.evaluate((p) => p.stop())
    }
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()))
  }
})
