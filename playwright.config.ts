import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', timeout: 25_000, fullyParallel: true, reporter: 'list',
  use: { baseURL: 'http://localhost:4174', viewport: { width: 1366, height: 820 }, launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
  webServer: { command: 'npm run preview -- --port 4174 --strictPort', url: 'http://localhost:4174', reuseExistingServer: true },
});
