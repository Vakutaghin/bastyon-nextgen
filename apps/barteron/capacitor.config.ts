import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'club.barteron.app',
  appName: 'Barteron NextGen',
  webDir: 'dist-native/capacitor',
  server: { androidScheme: 'https' },
  plugins: { SystemBars: { insetsHandling: 'disable' } },
  android: { minWebViewVersion: 89, allowMixedContent: false },
}

export default config
