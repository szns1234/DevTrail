import { test, expect } from '@playwright/test';

test('渲染层：空状态、表单保存、项目导航、文档详情与深色主题', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
        const timestamp = '2026-12-02T08:00:00.000Z';
        const state: any = { projects: [], companies: [], paths: [], logs: [], milestones: [], documents: [], tags: [], trash: [], categories: [{ id: 'c1', name: '架构说明' }], settings: {}, databasePath: 'E:\\local-data\\project-hub.sqlite3', backupWarning: null };
        const api: any = {
            snapshot: async () => structuredClone(state), setDirty: () => {}, pathCheck: async () => true,
            chooseDirectory: async () => 'E:\\workspace\\demo',
            save: async (input: any) => {
                const row = { id: crypto.randomUUID(), ...input.data, created_at: timestamp, updated_at: timestamp, tags: (input.tags ?? []).map((name: string) => ({ id: name, name })) };
                state[input.kind === 'project' ? 'projects' : input.kind === 'log' ? 'logs' : input.kind === 'milestone' ? 'milestones' : 'documents'].push(row);
                if (input.kind === 'project') state.paths.push({ id: crypto.randomUUID(), project_id: row.id, label: '主目录', absolute_path: input.data.path, is_primary: 1, exists: true });
                return row;
            },
            settings: async (input: any) => { Object.assign(state.settings, input); },
            search: async () => ({ items: [], total: 0 }),
            openPath: async () => {}, copyPath: async () => {}, openDataDirectory: async () => {},
            rebuildSearch: async () => {}, backup: async () => null, restore: async () => false
        };
        Object.defineProperty(window, 'hub', { value: api });
    });
    await page.goto('http://localhost:4173');
    await expect(page.getByRole('heading', { name: '所有项目' })).toBeVisible();
    await page.screenshot({ path: 'test-results/empty-workspace.png', fullPage: true });
    await page.getByRole('button', { name: '新建项目', exact: true }).click();
    await page.getByLabel('项目名称', { exact: true }).fill('TastLog 项目工作台');
    await page.getByPlaceholder('E:\\workspace\\my-project').fill('E:\\workspace\\TastLog');
    await page.getByLabel('项目说明').fill('集中管理项目路径、开发记录与技术资料，离线也能随时查阅。');
    await page.getByRole('button', { name: '保存 · Ctrl+S' }).click();
    await expect(page.getByRole('heading', { name: 'TastLog 项目工作台' })).toBeVisible();
    await page.screenshot({ path: 'test-results/project-workspace.png', fullPage: true });
    await page.getByRole('button', { name: '进入项目' }).click();
    await expect(page.getByRole('button', { name: '打开目录' })).toBeVisible();
    await page.getByRole('button', { name: '编写文档' }).click();
    await page.getByLabel('标题', { exact: true }).fill('本地存储架构说明');
    await page.getByPlaceholder('支持 Markdown。记录背景、过程和结论…').fill('# 本地存储\nSQLite 保证离线可用。');
    await page.getByRole('button', { name: '保存 · Ctrl+S' }).click();
    await page.getByRole('tab', { name: '技术文档' }).click();
    await page.getByRole('button', { name: '新建文档', exact: true }).click();
    await page.getByLabel('标题', { exact: true }).fill('未保存的临时资料');
    await page.getByRole('button', { name: /^取\s*消$/ }).click();
    await expect(page.getByText('可以继续编辑并保存，或放弃本次修改。')).toBeVisible();
    await page.getByRole('button', { name: '放弃修改', exact: true }).click();
    await page.getByRole('heading', { name: '本地存储架构说明' }).click();
    await expect(page.getByRole('dialog').getByText('SQLite 保证离线可用。')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click();
    await page.getByRole('button', { name: '切换主题' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: 'test-results/dark-documents.png', fullPage: true });
    await page.getByRole('button', { name: '全部文档', exact: true }).click();
    await expect(page.getByRole('heading', { name: '本地存储架构说明' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder('搜索项目、路径、日志或文档正文…')).toBeVisible();
    expect(errors).toEqual([]);
});
