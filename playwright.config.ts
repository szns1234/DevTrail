import { defineConfig } from '@playwright/test';
export default defineConfig({
    testDir: './tests/e2e', workers: 1, timeout: 45000,
    use: { screenshot: 'only-on-failure', trace: 'retain-on-failure' },
    reporter: 'list',
    webServer: {
        command: 'npm run dev -- --rendererOnly',
        url: 'http://localhost:5173',
        reuseExistingServer: false
    },
    projects: [{ name: 'electron', testMatch: ['desktop.spec.ts', 'startup.spec.ts'] }]
});
