import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.bastyon.app',
  appName: 'Bastyon NextGen',
  webDir: 'dist',
  plugins: {
    // MainActivity.fitKeyboard already resizes the WebView and supplies safe-area insets.
    // On Android 15+ SystemBars would also add the full IME height as a bottom margin.
    SystemBars: { insetsHandling: 'disable' },
  },
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
}

export default config
