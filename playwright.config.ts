import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',

  use: {
    baseURL: 'http://localhost:1980',
    trace: 'on-first-retry',
    // Тексты в e2e — русские; без этого браузер отдаёт en-US, и getByText
    // не находит ни одной подписи (N35).
    locale: 'ru-RU',
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: process.env.E2E_CALLS_HOMESERVER
          ? {
              ignoreDefaultArgs: process.env.E2E_CALLS_SOUND === '1' ? ['--mute-audio'] : [],
              args: [
                '--use-fake-device-for-media-stream',
                '--use-fake-ui-for-media-stream',
                '--autoplay-policy=no-user-gesture-required',
              ],
            }
          : undefined,
      },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],

  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:1980',
    reuseExistingServer: !process.env.CI,
  },
})
