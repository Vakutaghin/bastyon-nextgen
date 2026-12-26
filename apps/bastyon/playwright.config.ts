import { defineConfig, devices } from '@playwright/test'

const pwa = process.env.E2E_DESIGN_PWA === '1'
const meshLab = process.env.E2E_MESH_LAB === '1'
const baseURL = meshLab
  ? process.env.E2E_SYNAPSE_URL!
  : pwa
    ? 'http://localhost:4198'
    : 'http://localhost:1980'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',

  use: {
    baseURL,
    // Сценарии прежнего интерфейса явно выбирают Classic один раз, до запуска.
    // Переход из шапки и перезагрузка используют уже реальный выбор пользователя.
    storageState: {
      cookies: [],
      origins: [{ origin: baseURL, localStorage: [{ name: 'bastyon_design', value: 'classic' }] }],
    },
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
    command: meshLab
      ? 'pnpm exec vite --host 127.0.0.1 --strictPort'
      : pwa
        ? 'pnpm preview --port 4198 --strictPort'
        : 'npm run dev',
    url: baseURL,
    reuseExistingServer: !meshLab && !process.env.CI,
  },
})
