import { test, expect, _electron as electron } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';

test('真实桌面：项目帐号新增、查看、编辑、删除与重启持久化', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'hub-accounts-'));
    const launch = () => electron.launch({ args: [resolve('out/main/index.js')],
        env: { ...process.env, PROJECT_HUB_DATA: folder } });
    let application = await launch();
    try {
        let page = await application.firstWindow();
        await expect(page.getByRole('heading', { name: '所有项目' })).toBeVisible();
        await page.evaluate(async directory => {
            await window.hub.taxonomy({ type: 'company', action: 'save', name: '帐号测试分组' });
            const company = (await window.hub.snapshot()).companies[0];
            await window.hub.save({ kind: 'project', tags: [], data: { name: '帐号测试项目',
                description: '', status: 'active', is_pinned: false, path: directory, company_id: company.id } });
        }, folder);
        await page.reload();
        await page.getByRole('button', { name: '打开项目', exact: true }).click();
        await page.getByRole('tab', { name: '帐号', exact: true }).click();
        await expect(page.getByText('还没有帐号，添加当前项目使用的第一个帐号。')).toBeVisible();
        for (const name of ['demo-admin', 'demo-reader']) {
            await page.getByRole('button', { name: '新增帐号', exact: true }).click();
            const editor = page.getByRole('dialog', { name: '新增帐号' });
            await editor.getByLabel('帐号名', { exact: true }).fill(name);
            await editor.getByLabel('密码', { exact: true }).fill(' demo-password ');
            await editor.getByLabel('备注', { exact: true }).fill('测试环境\nhttps://example.com');
            await editor.getByRole('button', { name: /^保\s*存$/ }).click();
            await expect(editor).toBeHidden();
        }
        const admin = page.locator('.account-card').filter({ has: page.getByRole('heading', { name: 'demo-admin', exact: true }) });
        await expect(admin.locator('code')).toHaveText('••••••••');
        await admin.getByRole('button', { name: '显示密码' }).click();
        await expect(admin.locator('code')).toHaveText(' demo-password ');
        await admin.getByRole('button', { name: /^编\s*辑$/ }).click();
        const edit = page.getByRole('dialog', { name: '编辑帐号' });
        await edit.getByLabel('密码', { exact: true }).fill('changed-demo-password');
        await edit.getByLabel('备注', { exact: true }).fill('已更新备注');
        await edit.getByRole('button', { name: /^保\s*存$/ }).click();
        await expect(edit).toBeHidden();
        await expect(admin.getByText('已更新备注', { exact: true })).toBeVisible();
        await page.screenshot({ path: 'test-results/project-accounts.png', fullPage: true });
        await application.close();
        application = await launch();
        page = await application.firstWindow();
        await page.getByRole('button', { name: '打开项目', exact: true }).click();
        await page.getByRole('tab', { name: '帐号', exact: true }).click();
        await expect(page.locator('.account-card')).toHaveCount(2);
        const reader = page.locator('.account-card').filter({ has: page.getByRole('heading', { name: 'demo-reader', exact: true }) });
        await reader.getByRole('button', { name: /^删\s*除$/ }).click();
        await page.getByRole('dialog', { name: '删除这条帐号记录？' }).getByRole('button', { name: '删除帐号' }).click();
        await expect(page.locator('.account-card')).toHaveCount(1);
        await expect(page.getByRole('heading', { name: 'demo-admin', exact: true })).toBeVisible();
    } finally { await application.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('真实桌面：项目、里程碑、日志、文档、搜索与回收站', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'hub-desktop-'));
    const application = await electron.launch({ args: [resolve('out/main/index.js')], env: { ...process.env, PROJECT_HUB_DATA: folder } });
    try {
        const page = await application.firstWindow();
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await expect(page).toHaveTitle('DevTrail · 开发轨迹');
        await expect(page.getByRole('heading', { name: '所有项目' })).toBeVisible();
        const privacyNotice = page.getByRole('complementary', { name: '隐私与使用边界' });
        await expect(privacyNotice).toBeInViewport();
        await expect(privacyNotice).toContainText('帐号密码均未加密');
        const privacyLayout = await privacyNotice.evaluate(notice => {
            const { bottom, height } = notice.getBoundingClientRect();
            return { bottomGap: window.innerHeight - bottom, height };
        });
        expect(privacyLayout.bottomGap).toBeCloseTo(0);
        expect(privacyLayout.height).toBeLessThanOrEqual(36);

        await privacyNotice.getByRole('button', { name: '管理备份' }).click();
        await expect(page.getByRole('heading', { name: '备份与恢复' })).toBeVisible();
        await expect(privacyNotice).toBeInViewport();
        await expect(page.getByRole('main').getByRole('button', { name: '添加标签' })).toHaveCount(0);
        await page.getByRole('navigation').getByRole('button', { name: '标签管理', exact: true }).click();
        await expect(page.getByRole('heading', { name: '标签管理', exact: true })).toBeVisible();
        await page.getByRole('button', { name: '添加标签' }).click();
        const addTag = page.getByRole('dialog', { name: '添加标签' });
        await addTag.getByRole('textbox', { name: '标签名称' }).fill('桌面测试标签');
        await addTag.getByRole('button', { name: /^保\s*存$/ }).click();
        await expect(addTag).toBeHidden();

        await page.getByRole('button', { name: '重命名：桌面测试标签' }).click();
        const renameTag = page.getByRole('dialog', { name: '重命名标签' });
        await renameTag.getByRole('textbox', { name: '标签名称' }).fill('已重命名标签');
        await renameTag.getByRole('button', { name: /^保\s*存$/ }).click();
        await expect(renameTag).toBeHidden();
        await page.getByRole('button', { name: '删除：已重命名标签' }).click();
        await page.getByRole('dialog', { name: '删除标签？' }).getByRole('button', { name: '确认删除' }).click();
        await expect(page.getByText('已重命名标签', { exact: true })).toHaveCount(0);

        await page.getByRole('navigation').getByRole('button', { name: '所有项目' }).click();
        await page.getByRole('button', { name: '项目分组', exact: true }).click();
        const manager = page.getByRole('dialog', { name: '项目分组', exact: true });
        await manager.getByRole('button', { name: '新建分组', exact: true }).click();
        await manager.getByRole('textbox', { name: '分组名称' }).fill('桌面测试分组');
        await manager.getByRole('button', { name: /^保\s*存$/ }).click();
        await expect(manager.getByRole('button', { name: '重命名：桌面测试分组' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(manager).toBeHidden();
        await page.getByRole('button', { name: '新建项目', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: '新建项目' });
        await dialog.getByLabel('项目名称', { exact: true }).fill('桌面测试项目');
        await dialog.getByPlaceholder('E:\\workspace\\my-project').fill(folder);
        await dialog.getByRole('combobox', { name: '所属分组' }).click();
        await page.getByRole('option', { name: '桌面测试分组', exact: true }).click();
        await dialog.getByRole('button', { name: '保存 · Ctrl+S' }).click();
        await expect(page.getByRole('heading', { name: '桌面测试项目' })).toBeVisible();
        await page.getByRole('button', { name: '进入项目' }).click();
        await page.getByRole('tab', { name: /待办/ }).click();
        await page.getByRole('button', { name: '新建待办' }).click();
        const todoDialog = page.getByRole('dialog', { name: '新建待办' });
        await todoDialog.getByLabel('待办标题', { exact: true }).fill('整理接口清单');
        await todoDialog.getByLabel('截止日期').fill('2026-12-20');
        await todoDialog.getByRole('button', { name: '保存 · Ctrl+S' }).click();
        await expect(todoDialog).toBeHidden();
        await expect(page.getByText('整理接口清单', { exact: true })).toBeVisible();
        await page.getByRole('checkbox', { name: '完成待办：整理接口清单' }).check();
        await expect(page.getByText(/完成于/)).toBeVisible();
        await page.getByRole('tab', { name: '里程碑' }).click();
        await page.getByRole('button', { name: '新建里程碑' }).first().click();
        await page.getByLabel('标题', { exact: true }).fill('完成原型');
        await page.getByRole('button', { name: '保存 · Ctrl+S' }).click();
        await page.getByRole('tab', { name: /开发日志/ }).click();
        await page.getByRole('button', { name: '新建开发日志' }).first().click();
        const templateSelect = page.getByLabel('快速模板');
        await templateSelect.click();
        await templateSelect.press('Enter');
        await expect(page.getByLabel('标题', { exact: true })).toHaveValue('今日开发进展');
        const logBody = page.getByPlaceholder('支持 Markdown。记录背景、过程和结论…');
        await expect(logBody).toHaveValue('## 已完成\n\n## 进行中\n\n## 下一步\n');
        await page.getByLabel('标题', { exact: true }).fill('记录开发进展');
        await logBody.fill('完成中文搜索功能');
        await page.getByLabel('关联里程碑').click();
        await page.getByText('完成原型', { exact: true }).last().click();
        await page.getByRole('button', { name: '保存 · Ctrl+S' }).click();
        await page.getByRole('tab', { name: '技术文档' }).click();
        await page.getByRole('button', { name: '新建文档' }).first().click();
        await page.getByLabel('标题', { exact: true }).fill('接口约定');
        const body = page.getByPlaceholder('支持 Markdown。记录背景、过程和结论…');
        await body.fill('# 接口约定\n中文全文检索验收');
        await page.getByRole('button', { name: '新建分类', exact: true }).click();
        await page.getByRole('textbox', { name: '分类名称' }).fill('项目交接');
        await page.getByRole('textbox', { name: '分类名称' }).press('Enter');
        await expect(page.getByRole('dialog').getByText('项目交接', { exact: true })).toBeVisible();
        await expect(body).toHaveValue('# 接口约定\n中文全文检索验收');
        await page.getByRole('button', { name: '保存 · Ctrl+S' }).click();
        await page.getByRole('tab', { name: '活动' }).click();
        const activity = page.locator('.record-list');
        await expect(activity.getByText('完成原型', { exact: true })).toBeVisible();
        await expect(activity.getByText('记录开发进展', { exact: true })).toBeVisible();
        await expect(activity.getByText('接口约定', { exact: true })).toBeVisible();
        await activity.getByRole('button', { name: /接口约定/ }).click();
        await expect(page.getByRole('dialog').getByRole('heading', { name: '接口约定' }).first()).toBeVisible();
        await page.keyboard.press('Escape');
        await page.getByRole('tab', { name: '技术文档' }).click();
        await page.getByRole('button', { name: '管理文档分类' }).click();
        const categories = page.getByRole('dialog', { name: '管理文档分类' });
        await categories.getByRole('button', { name: '删除：会议纪要' }).click();
        await expect(categories.getByRole('combobox', { name: '迁移目标分类' })).toHaveCount(0);
        await categories.getByRole('button', { name: '确认删除' }).click();
        await categories.getByRole('button', { name: '删除：项目交接' }).click();
        await expect(categories.getByRole('button', { name: '迁移并删除' })).toBeDisabled();
        await categories.getByRole('combobox', { name: '迁移目标分类' }).click();
        await page.getByRole('option', { name: '架构说明' }).click();
        await categories.getByRole('button', { name: '迁移并删除' }).click();
        await expect(categories.getByRole('button', { name: '新建分类' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(categories).toBeHidden();
        await expect(page.locator('.content-card').getByText('架构说明')).toBeVisible();
        await page.keyboard.press('Control+k');
        await page.getByPlaceholder('搜索项目、路径、日志或文档正文…').fill('全文检索验收');
        await page.getByRole('heading', { name: '接口约定' }).click();
        await expect(page.getByRole('dialog').getByRole('heading', { name: '接口约定' }).first()).toBeVisible();
        await page.getByRole('button', { name: '移入回收站' }).click();
        await page.getByRole('button', { name: '确认删除' }).click();
        await page.getByRole('button', { name: '回收站', exact: true }).click();
        await expect(page.getByRole('heading', { name: '接口约定' })).toBeVisible();
        await page.getByRole('button', { name: /^恢\s*复$/ }).click();
        await page.getByRole('dialog').getByRole('button', { name: /^恢\s*复$/ }).click();
        await expect(page.getByText('回收站为空')).toBeVisible();
        await page.screenshot({ path: 'test-results/desktop.png', fullPage: true });
        expect(errors).toEqual([]);
    } finally { await application.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('真实桌面：公司分组、项目归属和搜索范围', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'hub-company-'));
    const application = await electron.launch({
        args: [resolve('out/main/index.js')], env: { ...process.env, PROJECT_HUB_DATA: folder }
    });
    try {
        const page = await application.firstWindow();
        const groupFilter = page.getByRole('combobox', { name: '项目分组' });
        await groupFilter.click();
        await expect(page.getByRole('option', { name: '未分组', exact: true })).toHaveCount(0);
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: '项目分组', exact: true }).click();
        const manager = page.getByRole('dialog', { name: '项目分组', exact: true });
        for (const company of ['A 公司', 'B 公司']) {
            await manager.getByRole('button', { name: '新建分组', exact: true }).click();
            await manager.getByRole('textbox', { name: '分组名称' }).fill(company);
            await manager.getByRole('button', { name: /^保\s*存$/ }).click();
            await expect(manager.getByRole('button', { name: `重命名：${company}` })).toBeVisible();
        }
        await page.keyboard.press('Escape');
        await expect(manager).toBeHidden();
        await expect(page.getByRole('button', { name: '项目分组', exact: true })).toBeFocused();
        await expect(page.getByRole('heading', { name: '所有项目' })).toBeVisible();
        for (const company of ['A 公司', 'B 公司']) {
            await page.getByRole('button', { name: '新建项目', exact: true }).click();
            const dialog = page.getByRole('dialog', { name: '新建项目' });
            await dialog.getByLabel('项目名称', { exact: true }).fill(`${company} 项目`);
            await dialog.getByPlaceholder('E:\\workspace\\my-project').fill(folder);
            await dialog.getByRole('combobox', { name: '所属分组' }).click();
            await page.getByRole('option', { name: company, exact: true }).click();
            await dialog.getByRole('button', { name: '保存 · Ctrl+S' }).click();
            await expect(dialog).toBeHidden();
        }
        await page.getByRole('combobox', { name: '项目分组' }).click();
        await page.getByRole('option', { name: 'A 公司', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'A 公司 项目' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'B 公司 项目' })).toHaveCount(0);
        await page.getByRole('button', { name: '搜索资料', exact: true }).click();
        await expect(page.getByRole('heading', { name: /A 公司 项目/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /B 公司 项目/i })).toHaveCount(0);
        await page.getByRole('combobox', { name: '项目分组' }).click();
        await expect(page.getByRole('option', { name: '未分组', exact: true })).toHaveCount(0);
        await page.getByRole('option', { name: '全部分组', exact: true }).click();
        await page.getByRole('button', { name: /^所有项目/ }).click();
        await page.getByRole('button', { name: '批量归组', exact: true }).click();
        await page.getByRole('checkbox', { name: '全选本页' }).press('Space');
        await expect(page.getByText('已选 2 个项目')).toBeVisible();
        await page.getByRole('button', { name: '移动到分组' }).click();
        const move = page.getByRole('dialog', { name: '移动到分组' });
        await expect(move.getByRole('button', { name: '确认移动' })).toBeDisabled();
        await move.getByRole('combobox', { name: '目标分组' }).click();
        await expect(page.getByRole('option', { name: '未分组', exact: true })).toHaveCount(0);
        await page.getByRole('option', { name: 'B 公司', exact: true }).click();
        await move.getByRole('button', { name: '确认移动' }).click();
        await expect(page.getByText('已将 2 个项目移动到「B 公司」。')).toBeVisible();
        const snapshot = await page.evaluate(async () => await window.hub.snapshot());
        const companyB = snapshot.companies.find(company => company.name === 'B 公司')!;
        expect(snapshot.projects.every(project => project.company_id === companyB.id)).toBeTruthy();
    } finally { await application.close(); rmSync(folder, { recursive: true, force: true }); }
});
