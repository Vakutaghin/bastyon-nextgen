import { ref, type Ref } from 'vue'
import type { MatrixCall, MatrixClient } from 'matrix-js-sdk'

/** Local audio must never wait for Matrix to acknowledge the mute indicator. */
export function useCallMicrophone(
  active: Ref<MatrixCall | null>,
  capturing: Ref<string | null>,
  interrupted: Ref<boolean>
) {
  const muted = ref(false)
  const micLost = ref(false)
  const restoringMic = ref(false)
  const muteSyncFailed = ref(false)
  let observed: MediaStreamTrack | undefined
  let revision = 0

  function observe(track?: MediaStreamTrack) {
    if (observed === track) return
    observed?.removeEventListener('ended', sync)
    observed = track
    observed?.addEventListener('ended', sync)
  }

  // track.stop() does not fire ended. Also run this on the existing call timer.
  function sync() {
    const call = active.value
    if (!call || call.callHasEnded() || !call.localUsermediaFeed) return
    const tracks = call.localUsermediaStream?.getAudioTracks() ?? []
    const live = tracks.filter((t) => t.readyState === 'live')
    observe(live[0])
    if (!restoringMic.value) micLost.value = !live.length
    capturing.value = live.length ? call.callId : null
    // A system hold disables the sender independently of the user's choice.
    if (live.length && !interrupted.value) muted.value = !live.some((t) => t.enabled)
  }

  function reset() {
    revision++
    observe()
    capturing.value = null
    muted.value = micLost.value = restoringMic.value = muteSyncFailed.value = false
  }

  async function toggleMute() {
    const call = active.value
    if (!call?.localUsermediaFeed || interrupted.value || restoringMic.value) return
    sync()
    if (micLost.value) return
    const target = !muted.value
    // Keep the SDK feed in sync so resume after a system hold preserves mute.
    call.localUsermediaFeed.setAudioVideoMuted(target, null)
    for (const track of call.localUsermediaStream!.getAudioTracks()) track.enabled = !target
    sync()
    const change = ++revision
    muteSyncFailed.value = false
    try {
      await call.sendMetadataUpdate()
    } catch {
      if (change === revision && active.value === call) muteSyncFailed.value = true
    }
  }

  async function restore(client: MatrixClient) {
    const call = active.value
    if (!call?.localUsermediaFeed || !micLost.value || restoringMic.value || interrupted.value)
      return
    restoringMic.value = true
    let replacement: MediaStream | undefined
    try {
      // The existing local feed retains ownership of the replacement tracks.
      replacement = await client.getMediaHandler().getUserMediaStream(true, false, false)
      if (active.value !== call || call.callHasEnded() || interrupted.value) return
      if (!replacement.getAudioTracks().some((track) => track.readyState === 'live')) return
      for (const track of replacement.getAudioTracks()) track.enabled = !muted.value
      call.localUsermediaFeed.setAudioVideoMuted(muted.value, null)
      await call.updateLocalUsermediaStream(replacement)
      if (active.value === call) replacement = undefined
    } catch {
      // Keep the recovery action available if permission or replaceTrack failed.
    } finally {
      replacement?.getTracks().forEach((track) => track.stop())
      if (active.value === call) {
        restoringMic.value = false
        sync()
      }
    }
  }

  return {
    capturing,
    muted,
    micLost,
    restoringMic,
    muteSyncFailed,
    sync,
    reset,
    toggleMute,
    restore,
  }
}
