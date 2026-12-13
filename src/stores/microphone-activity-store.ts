import { defineStore } from 'pinia'

// Reservations include the wait for OS permission. An incoming call may
// ring during recording, but must never stop or send an unfinished message.
export const useMicrophoneActivityStore = defineStore('microphone-activity', {
  state: () => ({ call: false, mesh: false, message: false, dictation: false }),
  getters: {
    recording: (state) => state.mesh || state.message || state.dictation,
  },
})
