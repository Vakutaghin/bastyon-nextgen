/**
 * Capacitor's WebChromeClient requests Android permission on getCurrentPosition.
 * Only an explicit request may trigger the prompt. Hand the fix to the very next
 * SDK read, without querying the device twice or persisting its coordinates.
 */
export function createWebViewLocation() {
  let fix: GeolocationCoordinates | undefined
  return {
    ready: () => !!fix,
    request() {
      return new Promise<void>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            fix = coords
            resolve()
          },
          reject,
          { timeout: 15_000, maximumAge: 30_000 }
        )
      })
    },
    async read() {
      if (!fix) throw new Error('location_unavailable')
      const { latitude, longitude } = fix
      fix = undefined
      return { latitude, longitude }
    },
  }
}
