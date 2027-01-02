// Loaded by Vite in an isolated test page. All signalling and media use the
// Matrix client and RTCPeerConnection from that page.
import { createApp, h, nextTick, ref, watch } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { i18n } from '../../src/i18n'
import { useMessengerStore } from '../../src/features/messenger/store/messenger-store'
import { useMessengerUiStore } from '../../src/features/messenger/store/messenger-ui-store'
import { useMicrophoneActivityStore } from '../../src/stores/microphone-activity-store'
import { useCallDiagnostics } from '../../src/features/messenger/services/audio-call/diagnostics'
import { useAudioCallStore } from '../../src/features/messenger/store/audio-call-store'
import { useUserRelationsStore } from '../../src/stores/user-relations-store'
import { useTorStore } from '../../src/stores/tor-store'
import AudioCallControl from '../../src/b-components/messenger/components/audio-call/audio-call-control.vue'
import AudioCallPanel from '../../src/b-components/messenger/components/audio-call/audio-call-panel.vue'
import { ClientEvent, CallEvent, type MatrixClient, type MatrixCall } from 'matrix-js-sdk'
import { CallEventHandlerEvent } from 'matrix-js-sdk/lib/webrtc/callEventHandler'
import { CallErrorCode } from 'matrix-js-sdk/lib/webrtc/call'
import { matrixService } from '../../src/features/messenger/services/matrix-service'
import { readAudioCallRoutes } from '../../src/features/messenger/services/audio-call/route'
import {
  readCallPermission,
  setCallPermission,
} from '../../src/features/messenger/services/audio-call/access'

export interface TestSession {
  user_id: string
  device_id: string
  access_token: string
}

export async function callProbe(server: string, session: TestSession, relay: boolean) {
  const peerSDK = (
    window as Window & { callProbeSDK?: Pick<typeof import('matrix-js-sdk'), 'createClient'> }
  ).callProbeSDK
  const pinia = createPinia()
  setActivePinia(pinia)
  const controller = useAudioCallStore(pinia)
  useUserRelationsStore(pinia).blocksLoaded = true
  const openRoom = ref('')
  const app = createApp({
    setup: () => () =>
      h('main', [
        h(AudioCallPanel),
        openRoom.value ? h(AudioCallControl, { roomId: openRoom.value }) : null,
      ]),
  })
  function click(key: string) {
    const label = i18n.global.t(
      key === 'decline' ? 'messenger.invite.decline' : 'messenger.calls.' + key
    )
    const btn = [...document.querySelectorAll('button')].find(
      (b) =>
        !b.closest('[data-state="closed"]') &&
        (b.textContent?.trim() === label ||
          (key === 'dial' && b.getAttribute('aria-label') === label))
    )
    if (!btn || btn.disabled) throw Error('Unavailable call control: ' + key)
    btn.click()
  }
  if (!peerSDK) {
    app
      .use(pinia)
      .use(i18n)
      .mount(document.body.appendChild(document.createElement('div')))
  }
  let connections = 0
  const NativePC = window.RTCPeerConnection
  window.RTCPeerConnection = class extends NativePC {
    constructor(options?: RTCConfiguration) {
      super(options)
      connections++
    }
  }
  let client: MatrixClient
  if (peerSDK) {
    client = peerSDK.createClient({
      baseUrl: server,
      userId: session.user_id,
      deviceId: session.device_id,
      accessToken: session.access_token,
      useAuthorizationHeader: true,
    })
    await client.startClient({ initialSyncLimit: 1 })
  } else {
    matrixService.configure(server)
    await matrixService.init(session.user_id, session.access_token, session.device_id)
    client = matrixService.getClient()
    const ui = useMessengerUiStore(pinia)
    ui.syncState = client.getSyncState() ?? 'STOPPED'
    client.on(ClientEvent.Sync, (state) => {
      ui.syncState = state
    })
  }
  async function legacyAccess(room: string, accepted: boolean | null) {
    await setCallPermission(client, room, accepted !== false)
    await client.sendStateEvent(room, 'm.room.request_calls_access', { accepted }, '')
  }
  client.setForceTURN(relay)
  const audio = new Audio()
  let call: MatrixCall | null = null
  let error: string | null = null
  function observe(next: MatrixCall) {
    call = next
    error = null
    const playRemote = () => {
      const stream = next.remoteUsermediaStream
      if (stream && audio.srcObject !== stream) {
        audio.srcObject = stream
        void audio.play().catch(() => {
          error = 'playback-failed'
        })
      }
    }
    if (peerSDK) next.on(CallEvent.FeedsChanged, playRemote)
    next.on(CallEvent.Hangup, () => {
      next.off(CallEvent.FeedsChanged, playRemote)
      audio.srcObject = null
    })
    if (peerSDK) playRemote()
    call.on(CallEvent.Error, (event) => {
      error = event.code
    })
  }
  if (peerSDK) client.on(CallEventHandlerEvent.Incoming, observe)
  else
    watch(
      () => controller.call,
      (next) => {
        if (next) observe(next)
      },
      { flush: 'sync' }
    )
  const observedInvites = new Set<string>()
  let switchOnInvite = false
  client.on(ClientEvent.ReceivedVoipEvent, (e) => {
    if (e.getType() !== 'm.call.invite' || !e.getId()) return
    if (switchOnInvite) {
      switchOnInvite = false
      useTorStore(pinia).enabled = true
    }
    observedInvites.add(e.getId()!)
  })
  let releaseMic: (() => void) | undefined
  let heldMic: MediaStream | undefined
  let releaseTurn: (() => void) | undefined
  let waitingForTurn = false
  return {
    blocksLoaded: (value: boolean) => {
      useUserRelationsStore(pinia).blocksLoaded = value
    },
    recording: (value: boolean) => {
      useMicrophoneActivityStore(pinia).message = value
    },
    answerBlocked: () =>
      [...document.querySelectorAll('button')].some(
        (b) => b.disabled && b.textContent?.trim() === i18n.global.t('messenger.calls.answer')
      ) && document.body.textContent?.includes(i18n.global.t('messenger.calls.recording')),
    waiting: () => !!controller.waitingName,
    remote: () => controller.remoteStatus,
    retry: () => controller.retryAnswer(),
    rowAction: (room: string) => controller.rowAction(room),
    log: (room: string) => controller.history(room).map((e) => [e.result, e.direction]),
    failEnd: (count: number) => {
      const current = call! as unknown as {
        sendVoipEvent: (type: string, ...args: unknown[]) => Promise<void>
      }
      const send = current.sendVoipEvent.bind(current)
      current.sendVoipEvent = (type, ...args) =>
        ['m.call.reject', 'm.call.hangup'].includes(type) && count-- > 0
          ? Promise.reject(Error('test'))
          : send(type, ...args)
    },
    deliveryFailed: () => controller.deliveryFailed,
    compact: () => document.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click(),
    muteLabel: () =>
      document.querySelector('button[aria-pressed]')?.textContent?.trim() ===
      i18n.global.t(controller.muted ? 'messenger.calls.unmute' : 'messenger.calls.mute'),
    failPromptOnce: () => {
      const send = client.sendStateEvent.bind(client)
      client.sendStateEvent = (...args) => {
        if (args[1] !== 'm.room.request_calls_access') return send(...args)
        client.sendStateEvent = send
        return Promise.reject(Error('test'))
      }
    },
    partialConsent: () =>
      document.querySelector('[role="dialog"] [role="alert"]')?.textContent ===
      i18n.global.t('messenger.calls.accessOn'),
    retryConsent: () => {
      const retry = [
        ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
      ].find((button) => button.textContent?.trim() === i18n.global.t('messenger.history.retry'))
      if (!retry || retry.disabled) throw Error('Missing access retry')
      retry.click()
    },
    delayOutgoingTurn: () => {
      const original = client.checkTurnServers.bind(client)
      client.checkTurnServers = async () => {
        client.checkTurnServers = original
        heldMic = client.getMediaHandler().userMediaStreams[0]
        await new Promise<void>((resolve) => {
          releaseTurn = resolve
        })
        return original()
      }
    },
    expireTurn: (stale: boolean) => {
      Object.assign(client, {
        turnServers: stale ? [{ urls: ['stun:127.0.0.1:9'] }] : [],
        turnServersExpiry: 0,
      })
    },
    freshTurn: () => {
      const active = call?.peerConn?.getConfiguration().iceServers
      const fresh = client.getTurnServers()[0]
      return (
        !!fresh &&
        !!active?.some(
          (s) =>
            s.username === fresh.username &&
            s.credential === fresh.credential &&
            String(s.urls) === String(fresh.urls)
        )
      )
    },
    denyMic: () => {
      const devices = navigator.mediaDevices
      const original = devices.getUserMedia.bind(devices)
      devices.getUserMedia = async () => {
        throw new DOMException('test', 'NotAllowedError')
      }
      releaseMic = () => {
        devices.getUserMedia = original
      }
    },
    failAnswer: () => {
      const current = call! as unknown as {
        sendVoipEvent: (type: string, ...args: unknown[]) => Promise<void>
      }
      const send = current.sendVoipEvent.bind(current)
      current.sendVoipEvent = (type, ...args) =>
        type === 'm.call.answer' ? Promise.reject(Error('test')) : send(type, ...args)
    },
    activeMic: () =>
      client
        .getMediaHandler()
        .userMediaStreams.some((stream) =>
          stream.getAudioTracks().some((t) => t.readyState === 'live')
        ),
    micStatus: () => ({
      enabled: call?.localUsermediaStream?.getAudioTracks()[0]?.enabled,
      muted: controller.muted,
      pressed: document.querySelector('button[aria-pressed]')?.getAttribute('aria-pressed'),
      lost: controller.micLost,
      capturing: !!controller.capturing,
      alert: !!document.querySelector('[role="alert"]'),
    }),
    failMetadata: () => {
      call!.sendMetadataUpdate = async () => {
        throw Error('test')
      }
    },
    delayMetadata: () => {
      const current = call!
      const send = current.sendMetadataUpdate.bind(current)
      current.sendMetadataUpdate = () => {
        current.sendMetadataUpdate = send
        return new Promise<void>((resolve) => {
          releaseMic = resolve
        })
      }
    },
    loseMic: (event: boolean) => {
      const track = call!.localUsermediaStream!.getAudioTracks()[0]!
      track.stop()
      if (event) track.dispatchEvent(new Event('ended'))
    },
    restoreMic: () => click('restoreMic'),
    freezeStats: () => {
      call!.peerConn!.getStats = () => new Promise<RTCStatsReport>(() => {})
    },
    observedInvite: (id: string) => observedInvites.has(id),
    delayMic: () => {
      const devices = navigator.mediaDevices
      const original = devices.getUserMedia.bind(devices)
      const wait = new Promise<void>((resolve) => {
        releaseMic = resolve
      })
      devices.getUserMedia = async (...args) => {
        devices.getUserMedia = original
        heldMic = await original(...args)
        await wait
        return heldMic
      }
    },
    micTrack: () => heldMic?.getTracks()[0]?.readyState,
    releaseMic: () => releaseMic?.(),
    delayIncomingTurn: () => {
      const original = client.checkTurnServers.bind(client)
      const wait = new Promise<void>((resolve) => {
        releaseTurn = resolve
      })
      client.checkTurnServers = async () => {
        if (controller.incoming && controller.call) {
          waitingForTurn = true
          await wait
          client.checkTurnServers = original
        }
        return original()
      }
    },
    waitingForTurn: () => waitingForTurn,
    releaseTurn: () => {
      releaseTurn?.()
    },
    connections: () => connections,
    // This browser has no native Tor. Resume Matrix, then switch the policy
    // synchronously as the SDK receives the invite, before it creates a PC.
    switchOnInvite: () => {
      switchOnInvite = true
      useTorStore(pinia).enabled = false
      client.retryImmediately()
    },
    tor: (enabled: boolean) => {
      useTorStore(pinia).enabled = enabled
      if (!enabled) client.retryImmediately()
    },
    receivedPackets: () => controller.metrics?.receiving.packets,
    liveRoute: () => controller.routes?.sending.kind,
    phase: () => controller.phase,
    routeChanges: () => controller.transitions.map((entry) => entry.sending),
    allowDirect: () => {
      const pc = call!.peerConn!
      pc.setConfiguration({ ...pc.getConfiguration(), iceTransportPolicy: 'all' })
    },
    restartIce: () => call!.peerConn!.restartIce(),
    playerMuted: () => document.querySelector('audio')?.muted,
    player: () => {
      const el = document.querySelector('audio')
      return !!el?.srcObject && !el.paused
    },
    muted: () => controller.muted,
    mute: () => click(controller.muted ? 'unmute' : 'mute'),
    testInvite: (room: string) =>
      client.sendEvent(room, 'm.call.invite' as never, {
        call_id: crypto.randomUUID(),
        version: '1',
        party_id: 'test',
        lifetime: 30000,
        offer: { type: 'offer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' },
      }),
    historyCount: (room: string, id: string) =>
      controller.history(room).filter((e) => e.id === id).length,
    callId: () => call?.callId,
    ready: () => client.isInitialSyncComplete(),
    probeRelays: () => useCallDiagnostics(pinia).check(new AbortController().signal),
    turnReady: () =>
      client.getTurnServers().length > 0 && client.getTurnServersExpiry() > Date.now(),
    create: (peerId: string) => matrixService.createDirectRoom(peerId),
    invited: (id: string) => client.getRoom(id)?.getMyMembership() === 'invite',
    join: async (id: string) => {
      if (peerSDK) await client.joinRoom(id)
      else await useMessengerStore(pinia).acceptInvite(id)
    },
    notice: () => controller.notice,
    visible: () => controller.visible,
    decline: () => click('decline'),
    permission: (room: string, user: string) => {
      const state = client.getRoom(room)?.currentState
      return state ? readCallPermission(state, user) : null
    },
    accessEvent: (room: string, sender: string) => {
      const event = client
        .getRoom(room)
        ?.currentState.getStateEvents('m.room.request_calls_access', '')
      if (event?.getSender() !== sender) return 'absent'
      return event.getContent().accepted
    },
    request: (room: string) => legacyAccess(room, null),
    accessAction: (room: string) => controller.action(room),
    consent: async (room: string, choice: 'request' | 'allow' | 'decline') => {
      if (peerSDK) {
        if (choice === 'request') await legacyAccess(room, null)
        else await legacyAccess(room, choice === 'allow')
      } else {
        openRoom.value = room
        await nextTick()
        const phone = document.querySelector<HTMLButtonElement>('[data-testid="chat-phone"]')
        if (!phone || phone.disabled) throw Error('Unavailable phone button')
        phone.click()
        await nextTick()
        click(choice)
      }
    },
    leaveView: () => {
      openRoom.value = ''
    },
    revoke: async (room: string) => {
      await setCallPermission(client, room, false)
    },
    dial: async (room: string) => {
      if (!peerSDK) {
        openRoom.value = room
        await nextTick()
        return click('dial')
      }
      const outgoing = client.createCall(room)
      if (!outgoing) throw new Error('VoIP unsupported')
      observe(outgoing)
      await outgoing.placeVoiceCall()
    },
    state: () => error ?? call?.state ?? null,
    answer: () => (peerSDK ? call!.answer(true, false) : click('answer')),
    relayIndex: async (backups: string[]) => {
      const report = await call!.peerConn!.getStats()
      for (const row of report.values()) {
        if (row.type !== 'transport' || !row.selectedCandidatePairId) continue
        const pair = report.get(row.selectedCandidatePairId)
        const local = report.get(pair?.localCandidateId)
        if (local?.candidateType !== 'relay') return -1
        if (local.relayProtocol === 'udp') return 0
        return backups.findIndex((address) => local.url === 'turn:' + address + '?transport=tcp')
      }
      return -1
    },
    sample: async () => {
      const pc = call!.peerConn!
      const routes = await readAudioCallRoutes(pc)
      let sent = 0
      let received = 0
      const report = await pc.getStats()
      report.forEach((entry) => {
        if (entry.kind !== 'audio') return
        if (entry.type === 'inbound-rtp') received += entry.packetsReceived
        if (entry.type === 'outbound-rtp') sent += entry.packetsSent
      })
      // Independent check for this audio-only, single-transport test.
      const transport = [...report.values()].find(
        (entry) => entry.type === 'transport' && entry.selectedCandidatePairId
      )
      const pair = report.get(transport?.selectedCandidatePairId)
      const local = report.get(pair?.localCandidateId)?.candidateType
      const remote = report.get(pair?.remoteCandidateId)?.candidateType
      const selected =
        local === 'relay' || remote === 'relay'
          ? 'turn'
          : [local, remote].every((type) => type === 'host' || type === 'srflx')
            ? 'direct'
            : null
      return { routes, sent, received, selected }
    },
    hangup: () => (peerSDK ? call!.hangup(CallErrorCode.UserHangup, false) : click('hangup')),
    closed: () => call?.peerConn?.signalingState === 'closed',
    stop: () => (peerSDK ? client.stopClient() : matrixService.stop()),
  }
}
