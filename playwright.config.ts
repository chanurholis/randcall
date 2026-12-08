import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3100);
export default defineConfig({
  testDir: 'e2e',
  workers: 1, // specs share one server queue; parallel files would pair with each other
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
    permissions: ['camera', 'microphone'],
  },
  webServer: {
    command: 'rm -rf test-results/e2e-data && node server/index.ts',
    env: { PORT: String(PORT), DATA_DIR: 'test-results/e2e-data' },
    url: `http://localhost:${PORT}/healthz`,
  },
});
