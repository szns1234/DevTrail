import { test, expect, _electron as electron } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// 同时覆盖开发模式的 React Refresh 注入和正式构建的严格 CSP。
for (const mode of ['development', 'production'] as const) {
    test(`${mode}：真实 Electron 首屏不白屏且 IPC 可用`, async () => {
        const folder = mkdtempSync(join(tmpdir(), 'hub-startup-'));
        const env: Record<string, string> = { PROJECT_HUB_DATA: folder };
        for (const [key, value] of Object.entries(process.env)) {
            if (value !== undefined) env[key] = value;
        }
        env.PROJECT_HUB_DATA = folder;
        delete env.ELECTRON_RENDERER_URL;
        if (mode === 'development') env.ELECTRON_RENDERER_URL = 'http://localhost:5173';
        const application = await electron.launch({ args: [resolve('out/main/index.js')], env });
        try {
            const page = await application.firstWindow();
            const errors: string[] = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => {
                if (message.type() === 'error') errors.push(message.text());
            });
            await page.waitForURL(mode === 'development' ? 'http://localhost:5173/**' : 'file:///**');
            await page.reload();
            await expect(page.getByRole('heading', { name: '所有项目', exact: true })).toBeVisible();
            await expect(page.getByRole('button', { name: '新建项目', exact: true })).toBeVisible();
            const projects = await page.evaluate(async () => (await window.hub.snapshot()).projects);
            expect(projects).toEqual([]);
            await page.getByRole('button', { name: '新建项目', exact: true }).click();
            await expect(page.getByRole('dialog', { name: '新建项目' })).toBeVisible();
            await page.getByRole('button', { name: /^取\s*消$/ }).click();
            await page.screenshot({ path: `test-results/${mode}-startup.png` });
            expect(errors).toEqual([]);
        } finally {
            await application.close();
            rmSync(folder, { recursive: true, force: true });
        }
    });
}
