import type { HostDevice } from './host-context'

export function detectDevice(tauri: boolean, capacitor: boolean): HostDevice {
  if (tauri) return 'tauri'
  if (capacitor) {
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent.toLowerCase()
      if (/iphone|ipad|ipod/.test(ua)) return 'capacitor_ios'
      if (/android/.test(ua)) return 'capacitor_android'
    }
    return 'capacitor_android'
  }
  return 'browser'
}

export function browserGeolocation(
  signal?: AbortSignal
): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('location:notavailable'))
      return
    }
    if (signal?.aborted) {
      reject(new Error('location:aborted'))
      return
    }
    const cancel = () => reject(new Error('location:aborted'))
    const done = () => signal?.removeEventListener('abort', cancel)
    signal?.addEventListener('abort', cancel, { once: true })
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        done()
        resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude })
      },
      (error) => {
        done()
        reject(
          new Error(
            error.code === 1
              ? 'location:denied'
              : error.code === 3
                ? 'geolocation_timeout'
                : 'location:notavailable'
          )
        )
      },
      { enableHighAccuracy: false, timeout: 15_000 }
    )
  })
}
