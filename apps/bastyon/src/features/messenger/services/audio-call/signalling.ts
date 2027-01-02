import { ClientEvent, type MatrixClient, type MatrixCall, type MatrixEvent } from 'matrix-js-sdk'
import { ref, shallowReactive } from 'vue'

const statusType = 'org.bastyon.call.status'
export type DeviceStatus = 'busy' | 'unavailable' | 'ringing'

// An advisory to the calling device only. It never rejects calls on behalf
// of other devices, creates timeline entries or discloses microphone errors.
export function reportDevice(client: MatrixClient, invite: MatrixEvent, status: DeviceStatus) {
  const { party_id: device, call_id } = invite.getContent()
  const peer = invite.getSender()
  if (!peer || typeof device !== 'string' || !device || device === '*') return
  const content = { call_id, room_id: invite.getRoomId(), status }
  void client
    .sendToDevice(statusType, new Map([[peer, new Map([[device, content]])]]))
    .catch(() => {})
}

export function deviceStatus(event: MatrixEvent, call: MatrixCall, peer: string) {
  const data = event.getContent()
  if (
    event.getType() !== statusType ||
    event.getSender() !== peer ||
    data.room_id !== call.roomId ||
    data.call_id !== call.callId
  )
    return
  const status = data.status
  if (status === 'busy' || status === 'unavailable' || status === 'ringing')
    return status as DeviceStatus
}

function terminal(e: MatrixEvent) {
  return !e.status && ['m.call.answer', 'm.call.reject', 'm.call.hangup'].includes(e.getType())
}

export function resolved(client: MatrixClient, room: string, id: string, includeAnswers = false) {
  return client
    .getRoom(room)
    ?.getLiveTimeline()
    .getEvents()
    .some(
      (e) =>
        terminal(e) &&
        (includeAnswers || e.getType() !== 'm.call.answer') &&
        e.getContent().call_id === id
    )
}

// Keep only live invites seen by the SDK admission hook. Never resume calls
// from pagination, a previous account or an already answered invite.
export function pendingInvites(client: MatrixClient) {
  const pending = shallowReactive(new Map<string, MatrixEvent>())
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  function drop(room: string) {
    clearTimeout(timers.get(room))
    timers.delete(room)
    pending.delete(room)
  }
  function cancel(e: MatrixEvent) {
    const room = e.getRoomId()
    if (room && terminal(e) && pending.get(room)?.getContent().call_id === e.getContent().call_id)
      drop(room)
  }
  client.on(ClientEvent.ReceivedVoipEvent, cancel)
  function keep(e: MatrixEvent) {
    const room = e.getRoomId()!
    const previous = pending.get(room)
    if (previous && previous.getTs() > e.getTs()) return
    drop(room)
    const left = Math.min(120000, e.getContent().lifetime) - Math.max(0, e.getLocalAge()) - 3000
    if (left <= 0 || resolved(client, room, e.getContent().call_id, true)) return
    pending.set(room, e)
    timers.set(
      room,
      setTimeout(() => drop(room), left)
    )
  }
  function resume(e: MatrixEvent, ready: () => boolean) {
    const room = e.getRoomId()!
    client.callEventHandler?.retryInvite(e, () => {
      if (pending.get(room) !== e) return false
      if (
        e.getLocalAge() >= Math.min(120000, e.getContent().lifetime) - 3000 ||
        resolved(client, room, e.getContent().call_id, true)
      ) {
        drop(room)
        return false
      }
      if (!ready()) return false
      drop(room)
      return true
    })
  }
  function dispose() {
    client.off(ClientEvent.ReceivedVoipEvent, cancel)
    for (const room of pending.keys()) drop(room)
  }
  return { pending, keep, resume, drop, dispose }
}

export function useEndDelivery(onFailure?: (call: MatrixCall) => void) {
  const failed = ref(false)
  const deadlines = new WeakMap<MatrixCall, number>()
  const setDeadline = (call: MatrixCall, expires: number) => deadlines.set(call, expires)
  function bind(client: MatrixClient) {
    let disposed = false
    const retry = async (call: MatrixCall, error: unknown, send: () => Promise<void>) => {
      const deadline = deadlines.get(call)
      // A failed local echo can otherwise block subsequent room messages.
      const discard = (err: unknown) => {
        const event = (err as { event?: MatrixEvent })?.event
        if (
          event?.status === 'not_sent' &&
          event.getRoomId() === call.roomId &&
          event.getContent().call_id === call.callId
        ) {
          try {
            client.cancelPendingEvent(event)
          } catch {
            // The SDK may already have removed the local echo.
          }
        }
      }
      discard(error)
      for (const delay of [450, 1200, 2500]) {
        await new Promise((resolve) => setTimeout(resolve, delay))
        if (disposed || resolved(client, call.roomId, call.callId, deadline !== undefined)) return
        if (deadline !== undefined && Date.now() >= deadline) break
        try {
          await send()
          return
        } catch (err) {
          discard(err)
        }
      }
      if (!disposed) {
        failed.value = true
        onFailure?.(call)
      }
    }
    client.onCallEndFailure = retry
    return () => {
      disposed = true
      client.onCallEndFailure = undefined
      failed.value = false
    }
  }
  return { failed, bind, setDeadline }
}
