import { defineConfig } from '@playwright/test';
export default defineConfig({
    testDir: './e2e', testMatch: 'renderer.spec.ts', workers: 1, timeout: 45000,
    use: { channel: 'msedge', headless: true, viewport: { width: 1440, height: 1000 } },
    webServer: { command: 'npx vite preview --outDir out/renderer --port 4173 --strictPort', cwd: process.cwd(), url: 'http://localhost:4173', reuseExistingServer: false },
    reporter: 'list'
});
