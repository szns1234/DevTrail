import { test, expect } from '@playwright/test';
import type { AccountSaveInput, AccountDeleteInput, ProjectAccount, Snapshot } from '../../src/shared/types';

test('渲染层：项目帐号列表、增删改、密码显示及窄窗口布局', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
        const timestamp = '2026-12-02T08:00:00.000Z';
        const state: Snapshot = { projects: [{ id: 'p1', name: '帐号演示项目', description: '本地项目帐号管理',
            status: 'active', company_id: null, updated_at: timestamp }], companies: [], paths: [],
            logs: [], milestones: [], documents: [], todos: [], tags: [], trash: [], categories: [],
            settings: {}, databasePath: 'local.sqlite3', backupWarning: null };
        let accounts: ProjectAccount[] = [];
        let failList = true;
        Object.defineProperty(window, 'hub', { value: {
            snapshot: async () => structuredClone(state), setDirty: () => {},
            accountList: async () => {
                if (failList) { failList = false; throw new Error('test load failure'); }
                return structuredClone(accounts);
            },
            accountSave: async (input: AccountSaveInput) => {
                const saved = { ...input, id: input.id ?? crypto.randomUUID(),
                    created_at: timestamp, updated_at: new Date().toISOString() };
                accounts = [...accounts.filter(row => row.id !== saved.id), saved];
                return structuredClone(saved);
            },
            accountDelete: async (input: AccountDeleteInput) => { accounts = accounts.filter(row => row.id !== input.id); },
            settings: async (input: Record<string, string>) => { Object.assign(state.settings, input); }
        } });
    });
    await page.goto('http://localhost:4173');
    await page.getByRole('button', { name: '打开项目', exact: true }).click();
    await page.getByRole('tab', { name: '帐号', exact: true }).click();
    await expect(page.getByText('无法读取帐号，请重试。')).toBeVisible();
    await page.getByRole('button', { name: /^重\s*试$/ }).click();
    await expect(page.getByText('还没有帐号，添加当前项目使用的第一个帐号。')).toBeVisible();
    for (const name of ['demo-admin', 'demo-reader']) {
        await page.getByRole('button', { name: '新增帐号', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: '新增帐号' });
        await dialog.getByRole('button', { name: /^保\s*存$/ }).click();
        await expect(dialog.getByText('请输入帐号名。')).toBeVisible();
        await dialog.getByLabel('帐号名', { exact: true }).fill(name);
        await dialog.getByLabel('密码', { exact: true }).fill(' demo-password ');
        await dialog.getByLabel('备注', { exact: true }).fill('测试环境\nhttps://example.com');
        await dialog.getByRole('button', { name: /^保\s*存$/ }).click();
        await expect(dialog).toBeHidden();
    }
    const admin = page.locator('.account-card').filter({ has: page.getByRole('heading', { name: 'demo-admin' }) });
    await expect(admin.locator('code')).toHaveText('••••••••');
    await admin.getByRole('button', { name: '显示密码' }).click();
    expect(await admin.locator('code').textContent()).toBe(' demo-password ');
    await admin.getByRole('button', { name: '隐藏密码' }).click();
    await admin.getByRole('button', { name: /^编\s*辑$/ }).click();
    const editor = page.getByRole('dialog', { name: '编辑帐号' });
    await editor.getByLabel('帐号名', { exact: true }).fill('demo-admin-updated');
    await editor.getByLabel('备注', { exact: true }).fill('已更新备注');
    await editor.getByRole('button', { name: /^保\s*存$/ }).click();
    await expect(editor).toBeHidden();
    await expect(page.getByText('已更新备注', { exact: true })).toBeVisible();
    const reader = page.locator('.account-card').filter({ has: page.getByRole('heading', { name: 'demo-reader' }) });
    await reader.getByRole('button', { name: /^删\s*除$/ }).click();
    await page.getByRole('dialog', { name: '删除这条帐号记录？' }).getByRole('button', { name: '删除帐号' }).click();
    await expect(page.locator('.account-card')).toHaveCount(1);
    await page.getByRole('button', { name: '新增帐号', exact: true }).click();
    const draft = page.getByRole('dialog', { name: '新增帐号' });
    await draft.getByLabel('帐号名', { exact: true }).fill('未保存帐号');
    await draft.getByRole('button', { name: /^取\s*消$/ }).click();
    await page.getByRole('dialog', { name: '放弃未保存的帐号修改？' }).getByRole('button', { name: '放弃修改' }).click();
    await expect(draft).toBeHidden();
    await page.screenshot({ path: 'test-results/project-accounts-renderer.png', fullPage: true });
    await page.setViewportSize({ width: 900, height: 700 });
    await page.getByRole('button', { name: '新增帐号', exact: true }).click();
    const box = await draft.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(480);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(700);
    await page.screenshot({ path: 'test-results/project-account-editor.png', fullPage: true });
    await draft.getByRole('button', { name: /^取\s*消$/ }).click();
    await page.getByRole('button', { name: '切换主题' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sage');
    await page.getByRole('button', { name: '切换主题' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(errors).toEqual([]);
});

test('渲染层：空状态、表单保存、项目导航、文档详情与深色主题', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
        const timestamp = '2026-12-02T08:00:00.000Z';
        const state: any = { projects: [], companies: [{ id: 'company-test', name: '测试分组' }], paths: [], logs: [], milestones: [], documents: [], todos: [], tags: [], trash: [], categories: [{ id: 'c1', name: '架构说明' }], settings: {}, databasePath: 'E:\\local-data\\project-hub.sqlite3', backupWarning: null };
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
    await expect(page.getByText('从第一个项目开始')).toBeVisible();
    await expect(page.getByRole('combobox', { name: '项目排序' })).toBeVisible();
    await expect(page.getByRole('button', { name: '全部项目' })).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: 'test-results/empty-workspace.png', fullPage: true });
    await page.getByRole('button', { name: '新建项目', exact: true }).click();
    await page.getByLabel('项目名称', { exact: true }).fill('TastLog 项目工作台');
    await page.getByRole('combobox', { name: '所属分组' }).click();
    await page.getByRole('option', { name: '测试分组', exact: true }).click();
    await page.getByPlaceholder('E:\\workspace\\my-project').fill('E:\\workspace\\TastLog');
    await page.getByLabel('项目说明').fill('集中管理项目路径、开发记录与技术资料，离线也能随时查阅。');
    await page.getByRole('button', { name: '保存 · Ctrl+S' }).click();
    await expect(page.getByRole('heading', { name: 'TastLog 项目工作台' })).toBeVisible();
    await expect(page.getByRole('button', { name: '打开项目：TastLog 项目工作台' })).toBeVisible();
    await expect(page.locator('.project-row-meta').getByText('更新于 2026/12/2')).toBeVisible();
    await page.getByRole('button', { name: '进行中', exact: true }).click();
    await expect(page.getByRole('button', { name: '预览项目：TastLog 项目工作台' })).toBeVisible();
    const projectSortSelect = page.getByRole('combobox', { name: '项目排序' });
    await projectSortSelect.click();
    await projectSortSelect.press('ArrowDown');
    await projectSortSelect.press('ArrowDown');
    await projectSortSelect.press('Enter');
    await page.screenshot({ path: 'test-results/project-workspace.png', fullPage: true });
    await page.locator('.project-toolbar .toolbar-tabs button').first().click();
    await page.getByRole('textbox', { name: '搜索项目' }).fill('不存在的项目');
    await expect(page.getByText('没有找到匹配的项目')).toBeVisible();
    await page.getByRole('button', { name: '清除筛选' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('button', { name: '打开项目：TastLog 项目工作台' })).toBeVisible();
    await expect(page.locator('.project-row')).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('button', { name: '打开项目：TastLog 项目工作台' }).click();
    await expect(page.getByRole('heading', { name: '里程碑进度' })).toBeVisible();
    await expect(page.getByText('还没有阶段节点', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '新建里程碑', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: /里程碑 0/ })).toBeVisible();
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
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sage');
    await page.getByRole('button', { name: '切换主题' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: 'test-results/dark-documents.png', fullPage: true });
    await page.getByRole('button', { name: '全部文档', exact: true }).click();
    await expect(page.getByRole('heading', { name: '本地存储架构说明' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder('搜索项目、路径、日志或文档正文…')).toBeVisible();
    expect(errors).toEqual([]);
});
