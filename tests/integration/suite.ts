import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, existsSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHub, BackupService } from '../../src/main/services/BackupService';
import { canonicalPath } from '../../src/main/services/HubService';
import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { backupBeforeMigration } from '../../src/main/database/connection';
import { migrateToV1, SCHEMA_VERSION } from '../../src/main/database/migrations';
import { UNGROUPED_COMPANY, type EntityKind, type Row } from '../../src/shared/types';

export async function runSuite(): Promise<void> {
    const folder = mkdtempSync(join(tmpdir(), 'project-hub-test-'));
    const filename = join(folder, 'test.sqlite3');
    const hub = createHub(filename);
    let passed = 0;
    const check = (name: string, work: () => void) => { work(); passed++; console.log('PASS:', name); };
    const save = (kind: EntityKind, data: Row, tags: string[] = [], old?: Row) => hub.save({
        kind, data, tags, id: old?.id, expectedUpdatedAt: old?.updated_at
    });
    const projectData = (name: string) => ({ name, description: '架构开发记录 Alpha', status: 'active', is_pinned: false, path: folder });
    const search = (query: string, extra: Row = {}) => hub.search.search({ query, tagIds: [], page: 1, ...extra });
    try {
        hub.taxonomy({ type: 'company', action: 'save', name: '初始分组' });
        const initialCompanyId = hub.snapshot().companies[0]?.id;
        assert.ok(initialCompanyId);
        check('新建项目必须选择有效分组', () => {
            assert.throws(() => save('project', projectData('未分组项目')), /必须选择所属分组/);
            assert.equal(hub.snapshot().projects.length, 0);
        });
        const p1 = save('project', { ...projectData('本地项目'), company_id: initialCompanyId }, ['开发', 'API']);
        const p2 = save('project', { ...projectData('第二项目'), company_id: initialCompanyId });
        check('创建项目及主路径、共享标签持久化', () => {
            assert.equal(hub.snapshot().projects.length, 2);
            assert.equal(hub.snapshot().paths.filter(path => path.project_id === p1.id).length, 1);
            assert.equal(hub.snapshot().tags.length, 2);
        });
        const accountOne = hub.accountSave({
            project_id: p1.id, account_name: '  工作帐号  ', password: '  secret  ', notes: '主帐号'
        });
        const accountTwo = hub.accountSave({
            project_id: p1.id, account_name: '备用帐号', password: 'password-2', notes: ''
        });
        check('帐号多条创建、列表归属及密码空白原样保留', () => {
            assert.deepEqual(hub.accountList(p1.id).map(account => account.id).sort(), [accountOne.id, accountTwo.id].sort());
            assert.equal(hub.accountList(p2.id).length, 0);
            assert.equal(accountOne.account_name, '工作帐号');
            assert.equal(accountOne.password, '  secret  ');
            assert.equal(hub.snapshot().logs.length, 0);
        });
        check('帐号输入边界、项目状态和跨项目编辑拒绝', () => {
            assert.throws(() => hub.accountSave({ project_id: p1.id, account_name: ' ', password: 'x', notes: '' }));
            assert.throws(() => hub.accountSave({ project_id: p1.id, account_name: 'a'.repeat(201), password: 'x', notes: '' }));
            assert.throws(() => hub.accountSave({ project_id: p1.id, account_name: 'x', password: '', notes: '' }));
            assert.throws(() => hub.accountSave({ project_id: p1.id, account_name: 'x', password: 'x'.repeat(4097), notes: '' }));
            assert.throws(() => hub.accountSave({ project_id: p1.id, account_name: 'x', password: 'x', notes: 'x'.repeat(10001) }));
            assert.throws(() => hub.accountSave({ ...accountOne, project_id: p2.id, expectedUpdatedAt: accountOne.updated_at }));
            assert.throws(() => hub.accountList(randomUUID()));
        });
        const updatedAccount = hub.accountSave({
            ...accountOne, account_name: '已更新帐号', notes: '已更新', expectedUpdatedAt: accountOne.updated_at
        });
        check('帐号编辑乐观锁及跨项目删除拒绝', () => {
            assert.ok(updatedAccount.updated_at > accountOne.updated_at);
            assert.throws(() => hub.accountSave({ ...accountOne, account_name: '旧版本', expectedUpdatedAt: accountOne.updated_at }));
            assert.throws(() => hub.accountDelete({ id: accountTwo.id, project_id: p2.id, expectedUpdatedAt: accountTwo.updated_at }));
            assert.throws(() => hub.accountDelete({ id: accountTwo.id, project_id: p1.id, expectedUpdatedAt: 'stale' }));
            assert.equal(hub.accountList(p1.id).length, 2);
        });
        hub.accountDelete({ id: accountTwo.id, project_id: p1.id, expectedUpdatedAt: accountTwo.updated_at });
        check('帐号硬删除立即从列表消失', () => assert.deepEqual(hub.accountList(p1.id).map(account => account.id), [updatedAccount.id]));
        check('帐号字段最大边界可保存且纯空白密码保留', () => {
            const boundary = hub.accountSave({ project_id: p2.id, account_name: 'a'.repeat(200), password: 'x'.repeat(4096), notes: 'n'.repeat(10000) });
            assert.equal(boundary.password.length, 4096);
            assert.equal(boundary.notes.length, 10000);
            const whitespace = hub.accountSave({ ...boundary, password: ' \t\n ', expectedUpdatedAt: boundary.updated_at });
            assert.equal(whitespace.password, ' \t\n ');
            hub.accountDelete({ id: whitespace.id, project_id: p2.id, expectedUpdatedAt: whitespace.updated_at });
        });
        check('两个数据库连接编辑帐号时拒绝过期保存和删除', () => {
            const original = hub.accountSave({ project_id: p2.id, account_name: '并发测试', password: 'old', notes: '' });
            const peer = createHub(filename);
            try {
                const current = peer.accountSave({ ...original, password: 'new', expectedUpdatedAt: original.updated_at });
                assert.throws(() => hub.accountSave({ ...original, password: 'overwrite', expectedUpdatedAt: original.updated_at }));
                assert.throws(() => hub.accountDelete({ id: original.id, project_id: p2.id, expectedUpdatedAt: original.updated_at }));
                assert.equal(hub.accountList(p2.id)[0].password, 'new');
                hub.accountDelete({ id: current.id, project_id: p2.id, expectedUpdatedAt: current.updated_at });
            } finally { peer.repo.db.close(); }
        });
        check('帐号不出现在快照与搜索，非法请求不产生条目', () => {
            assert.equal(search('已更新帐号').total, 0);
            assert.equal(JSON.stringify(hub.snapshot()).includes('  secret  '), false);
            assert.equal(hub.accountList(p1.id).length, 1);
            assert.throws(() => hub.accountSave({ ...updatedAccount, project_id: randomUUID(), expectedUpdatedAt: updatedAccount.updated_at }));
            assert.throws(() => hub.accountSave({ ...updatedAccount, id: randomUUID(), expectedUpdatedAt: updatedAccount.updated_at }));
            assert.throws(() => hub.accountSave({ ...updatedAccount, expectedUpdatedAt: undefined }));
            assert.throws(() => hub.accountDelete({ id: updatedAccount.id, project_id: p1.id, expectedUpdatedAt: accountOne.updated_at }));
            assert.throws(() => hub.accountDelete({ id: randomUUID(), project_id: p1.id, expectedUpdatedAt: updatedAccount.updated_at }));
        });
        check('非法创建整体回滚，不产生孤立项目', () => {
            assert.throws(() => save('project', { ...projectData('回滚'), path: 'relative' }));
            assert.equal(hub.snapshot().projects.length, 2);
        });
        const path1 = hub.snapshot().paths.find(path => path.project_id === p1.id)!;
        const secondaryDir = join(folder, '中文 空格'); mkdirSync(secondaryDir);
        const path2 = hub.pathSave({ project_id: p1.id, label: '文档目录', absolute_path: secondaryDir, is_primary: true });
        check('主路径切换且每项目最多一个主路径', () => {
            assert.equal(hub.snapshot().paths.filter(path => path.project_id === p1.id && path.is_primary).length, 1);
            assert.equal(hub.pathById(path2.id).is_primary, 1);
        });
        check('重复路径、相对路径与设备路径拒绝', () => {
            assert.throws(() => hub.pathSave({ project_id: p1.id, label: '重复', absolute_path: secondaryDir, is_primary: false }));
            assert.throws(() => canonicalPath('relative/path'));
            assert.throws(() => canonicalPath('\\\\?\\C:\\x'));
            if (process.platform === 'win32') {
                assert.throws(() => canonicalPath('\\root-relative'));
                assert.equal(canonicalPath('E:\\').absolute, 'E:\\');
            }
        });
        hub.pathDelete(path2.id);
        check('移除主路径自动补位，最后一个路径不可删，真实目录保留', () => {
            assert.equal(hub.pathById(path1.id).is_primary, 1);
            assert.throws(() => hub.pathDelete(path1.id));
            assert.equal(existsSync(secondaryDir), true);
        });
        const milestone = save('milestone', { project_id: p1.id, title: '架构里程碑', description_md: '设计完成', status: 'planned' });
        const log = save('log', { project_id: p1.id, title: '开发日志', body_md: '中文全文搜索 API "引号" emoji😀 架构说明书', occurred_on: '2026-12-02', log_type: 'progress', milestone_id: milestone.id }, ['开发']);
        const category = hub.snapshot().categories[0];
        const doc = save('document', { project_id: p1.id, category_id: category.id, title: '接口文档', body_md: '# API\n架构说明书 foo.bar 😀' }, ['开发', 'API']);
        const todo = save('todo', { project_id: p1.id, title: '完成后端联调', due_date: '2026-12-10', is_done: false });
        const doneTodo = save('todo', { project_id: p1.id, title: '完成后端联调', due_date: '2026-12-10', is_done: true }, [], todo);
        check('待办创建、完成时间、归属校验与检索', () => {
            assert.ok(doneTodo.completed_at);
            assert.equal(hub.snapshot().todos.find(row => row.id === todo.id)?.is_done, 1);
            assert.throws(() => save('todo', { project_id: randomUUID(), title: '无效待办', is_done: false }));
            assert.ok(search('完成后端联调', { projectId: p1.id, kind: 'todo' }).total > 0);
        });
        check('拒绝跨项目里程碑关联且事务回滚', () => {
            assert.throws(() => save('log', { ...log, project_id: p2.id }));
            assert.equal(hub.snapshot().logs.length, 1);
        });
        check('中文短词、长词、英文、标点、引号与 emoji 检索', () => {
            for (const query of ['中', '中文', '架构说明书', 'api', '"引号"', '😀', 'foo.bar']) assert.ok(search(query).total > 0, query);
            assert.equal(search('不存在的词语').total, 0);
        });
        check('项目、类型、分类与多标签 AND 过滤', () => {
            const tags = hub.snapshot().tags.map(tag => tag.id);
            assert.equal(search('', { tagIds: tags, kind: 'document' }).total, 1);
            assert.equal(search('', { projectId: p2.id, kind: 'document' }).total, 0);
            assert.equal(search('', { categoryId: category.id }).total, 1);
        });
        const complete = save('milestone', { ...milestone, status: 'completed' }, [], milestone);
        check('里程碑完成、重新打开与非法状态保护', () => {
            assert.ok(complete.completed_at);
            assert.throws(() => save('milestone', { ...complete, status: 'cancelled' }, [], complete));
        });
        const reopened = save('milestone', { ...complete, status: 'in_progress' }, [], complete);
        assert.equal(reopened.completed_at, null);
        const updated = save('document', { ...doc, body_md: '修改后的唯一词条' }, ['开发'], doc);
        check('乐观锁拒绝旧版本，搜索随编辑即时更新', () => {
            assert.throws(() => save('document', { ...doc, title: '旧版本覆盖' }, [], doc));
            assert.equal(search('唯一词条').total, 1);
            assert.equal(search('foo.bar').total, 0);
            assert.ok(updated.updated_at > doc.updated_at);
        });
        const devTag = hub.snapshot().tags.find(tag => tag.name === '开发')!;
        hub.taxonomy({ type: 'tag', action: 'save', id: devTag.id, name: '研发' });
        check('标签重命名更新所有引用且规范化去重', () => {
            assert.ok(hub.snapshot().documents[0].tags.some((tag: Row) => tag.name === '研发'));
            assert.throws(() => hub.taxonomy({ type: 'tag', action: 'save', name: ' api ' }));
        });
        const targetCategory = hub.snapshot().categories.find(c => c.id !== category.id)!;
        check('空分类无需迁移即可删除', () => {
            const emptyId = hub.taxonomy({ type: 'category', action: 'save', name: '空分类' });
            assert.ok(emptyId);
            hub.taxonomy({ type: 'category', action: 'delete', id: emptyId });
            assert.ok(!hub.snapshot().categories.some(item => item.id === emptyId));
        });
        hub.remove({ kind: 'document', id: doc.id, mode: 'trash' });
        check('删除有引用的分类必须迁移，回收站文档也保留', () => {
            assert.equal(hub.snapshot().categories.find(item => item.id === category.id)?.document_count, 1);
            assert.throws(() => hub.taxonomy({ type: 'category', action: 'delete', id: category.id }));
            assert.throws(() => hub.taxonomy({ type: 'category', action: 'delete', id: category.id, targetId: category.id }));
            hub.taxonomy({ type: 'category', action: 'delete', id: category.id, targetId: targetCategory.id });
            assert.equal(hub.snapshot().trash.find(row => row.id === doc.id)?.category_id, targetCategory.id);
        });
        check('软删除退出搜索并进入回收站', () => {
            assert.equal(search('唯一词条').total, 0);
            assert.ok(hub.snapshot().trash.some(row => row.id === doc.id));
        });
        hub.remove({ kind: 'document', id: doc.id, mode: 'restore' });
        hub.remove({ kind: 'milestone', id: milestone.id, mode: 'trash' });
        check('删除里程碑仍保留日志历史关联', () => assert.equal(hub.snapshot().logs[0].milestone_id, milestone.id));
        hub.remove({ kind: 'project', id: p1.id, mode: 'trash' });
        check('删除父项目统一隐藏子资料并阻止单项恢复', () => {
            assert.equal(hub.snapshot().logs.length, 0);
            assert.equal(search('唯一词条').total, 0);
            assert.throws(() => hub.remove({ kind: 'milestone', id: milestone.id, mode: 'restore' }));
            assert.throws(() => hub.accountList(p1.id));
            assert.throws(() => hub.accountSave({ ...updatedAccount, expectedUpdatedAt: updatedAccount.updated_at }));
            assert.throws(() => hub.accountDelete({ id: updatedAccount.id, project_id: p1.id, expectedUpdatedAt: updatedAccount.updated_at }));
        });
        hub.remove({ kind: 'project', id: p1.id, mode: 'restore' });
        check('恢复项目不恢复原本已删除子项', () => {
            assert.equal(hub.snapshot().milestones.length, 0);
            assert.equal(hub.snapshot().documents.length, 1);
            assert.equal(hub.accountList(p1.id)[0].id, updatedAccount.id);
        });
        hub.remove({ kind: 'milestone', id: milestone.id, mode: 'purge' });
        check('永久删除里程碑解除日志引用且外键有效', () => {
            assert.equal(hub.snapshot().logs[0].milestone_id, null);
            assert.equal((hub.repo.db.pragma('foreign_key_check') as Row[]).length, 0);
        });
        hub.settings({ theme: 'dark' });
        const projectFile = join(secondaryDir, '不应进入备份.txt');
        writeFileSync(projectFile, '项目目录中的实际文件不属于资料库备份');
        const backup = new BackupService(hub);
        const backupPath = join(folder, 'backup.sqlite3');
        await backup.backup(backupPath);
        check('WAL 在线备份快照与全部资料字段有效，实际目录文件不打包', () => {
            const summary = backup.inspect(backupPath);
            assert.equal(summary.projects, 2);
            assert.equal(summary.paths, 3);
            assert.equal(summary.logs, 1);
            assert.equal(summary.milestones, 0);
            assert.equal(summary.documents, 1);
            assert.equal(summary.todos, 1);
            assert.equal(summary.accounts, 1);
            assert.equal(summary.tags, 2);
            assert.equal(summary.categories, 3);
            assert.equal(summary.companies, 1);
            assert.equal(summary.trash, 0);
            assert.equal(existsSync(projectFile), true);
            assert.equal((hub.repo.db.prepare('SELECT password FROM project_accounts WHERE id=?').get(updatedAccount.id) as Row).password, '  secret  ');
            const backupDb = new Database(backupPath, { readonly: true });
            try {
                assert.equal((backupDb.prepare('SELECT count(*) AS count FROM project_paths').get() as Row).count, 3);
                assert.equal(readFileSync(projectFile, 'utf8'), '项目目录中的实际文件不属于资料库备份');
                assert.equal(readFileSync(backupPath).includes(Buffer.from('项目目录中的实际文件不属于资料库备份')), false);
            } finally { backupDb.close(); }
        });
        const malformedAccounts = join(folder, 'missing-account-fields.sqlite3');
        await backup.backup(malformedAccounts);
        const malformedDb = new Database(malformedAccounts);
        try { malformedDb.exec('ALTER TABLE project_accounts RENAME COLUMN notes TO invalid_notes'); }
        finally { malformedDb.close(); }
        check('v4备份缺少帐号字段时拒绝恢复', () => assert.throws(() => backup.inspect(malformedAccounts)));
        const corrupt = join(folder, 'broken.sqlite3'); writeFileSync(corrupt, 'invalid sqlite');
        check('损坏恢复文件被拒绝', () => assert.throws(() => backup.inspect(corrupt)));
        await assert.rejects(() => backup.backup(filename));
        await assert.rejects(() => backup.restore(corrupt, async () => true));
        assert.equal(hub.snapshot().projects.length, 2);
        assert.equal(await backup.restore(backupPath, async () => false), false);
        hub.repo.db.pragma(`user_version=${SCHEMA_VERSION + 1}`);
        await backup.backup(join(folder, 'future.sqlite3'));
        hub.repo.db.pragma(`user_version=${SCHEMA_VERSION}`);
        check('未来版本备份拒绝且恢复取消保留当前库', () => {
            assert.throws(() => backup.inspect(join(folder, 'future.sqlite3')));
            assert.equal(hub.snapshot().projects.length, 2);
        });
        save('project', { ...projectData('备份之后新增'), company_id: initialCompanyId });
        assert.equal(hub.snapshot().projects.length, 3);
        await backup.restore(backupPath, async () => true);
        check('整体恢复与重建索引一致且帐号数据保留', () => {
            assert.equal(hub.snapshot().projects.length, 2);
            assert.equal(hub.snapshot().settings.theme, 'dark');
            assert.equal(search('唯一词条').total, 1);
            assert.equal(hub.accountList(p1.id)[0].password, '  secret  ');
        });
        hub.taxonomy({ type: 'company', action: 'save', name: 'A 公司' });
        hub.taxonomy({ type: 'company', action: 'save', name: 'B 公司' });
        const [companyA, companyB] = hub.snapshot().companies;
        const currentProject = hub.snapshot().projects.find(project => project.id === p1.id)!;
        const assigned = save('project', { ...currentProject, company_id: companyA.id }, [], currentProject);
        const otherProject = hub.snapshot().projects.find(project => project.id === p2.id)!;
        save('project', { ...otherProject, company_id: companyB.id }, [], otherProject);
        check('公司分组的归属校验、名称去重及搜索过滤', () => {
            assert.throws(() => hub.taxonomy({ type: 'company', action: 'save', name: ' ａ 公司 ' }));
            assert.throws(() => save('project', { ...assigned, company_id: randomUUID() }, [], assigned));
            assert.equal(search('唯一词条', { companyId: companyA.id }).items[0].company_name, 'A 公司');
            assert.equal(search('唯一词条', { companyId: companyB.id }).total, 0);
            assert.equal(search('', { companyId: UNGROUPED_COMPANY }).total, 0);
        });
        hub.taxonomy({ type: 'company', action: 'save', id: companyA.id, name: '甲方公司' });
        check('公司改名即时可见，删除分组不删除项目及资料', () => {
            assert.equal(search('', { companyId: companyA.id, kind: 'log' }).items[0].company_name, '甲方公司');
            hub.taxonomy({ type: 'company', action: 'delete', id: companyA.id });
            assert.equal(search('唯一词条', { companyId: UNGROUPED_COMPANY }).total, 1);
            assert.equal(hub.snapshot().projects.find(project => project.id === p1.id)?.company_id, null);
            assert.equal(hub.snapshot().logs.length, 1);
            assert.equal(hub.snapshot().paths.length, 2);
            assert.throws(() => save('project', assigned, [], assigned));
        });
        check('批量归组原子提交，搜索范围随项目更新', () => {
            assert.throws(() => hub.moveProjects({ projectIds: [p1.id, randomUUID()], companyId: companyB.id }));
            assert.throws(() => hub.moveProjects({ projectIds: [p1.id], companyId: randomUUID() }));
            assert.equal(search('唯一词条', { companyId: UNGROUPED_COMPANY }).total, 1);
            hub.moveProjects({ projectIds: [p1.id, p2.id, p1.id], companyId: companyB.id });
            assert.equal(search('唯一词条', { companyId: companyB.id }).total, 1);
            hub.moveProjects({ projectIds: [p1.id, p2.id], companyId: null });
            assert.ok(hub.snapshot().projects.every(project => project.company_id === null));
            assert.equal(hub.snapshot().paths.length, 2);
        });
        const legacyPath = join(folder, 'v1.sqlite3');
        const legacy = new Database(legacyPath);
        try {
            migrateToV1(legacy);
            const timestamp = new Date().toISOString();
            legacy.prepare(`INSERT INTO projects(id,name,description,status,created_at,updated_at)
                VALUES (?,?,?,?,?,?)`).run(p1.id, '旧项目', '', 'active', timestamp, timestamp);
            legacy.prepare(`INSERT INTO development_logs(id,project_id,title,body_md,occurred_on,log_type,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?)`).run(log.id, p1.id, '旧日志', '保留下来的记录', '2026-12-02', 'progress', timestamp, timestamp);
        } finally { legacy.close(); }
        const legacySnapshot = await backupBeforeMigration(legacyPath);
        assert.ok(legacySnapshot);
        const upgraded = createHub(legacyPath);
        try {
            check('旧库升级前备份，旧项目和日志保留且默认未分组', () => {
                assert.equal(backup.inspect(legacySnapshot).projects, 1);
                assert.equal(upgraded.repo.db.pragma('user_version', { simple: true }), SCHEMA_VERSION);
                assert.equal(upgraded.snapshot().projects[0].company_id, null);
                assert.equal(upgraded.snapshot().logs[0].id, log.id);
                assert.equal(upgraded.snapshot().companies.length, 0);
                assert.deepEqual(upgraded.accountList(p1.id), []);
                const migratedAccount = upgraded.accountSave({ project_id: p1.id, account_name: '迁移后帐号', password: 'local', notes: '' });
                assert.equal(upgraded.accountList(p1.id)[0].id, migratedAccount.id);
            });
        } finally { upgraded.repo.db.close(); }
        await backup.restore(legacySnapshot, async () => true);
        check('旧版备份可恢复并打开为新库', () => {
            assert.equal(hub.repo.db.pragma('user_version', { simple: true }), SCHEMA_VERSION);
            assert.equal(search('保留下来的记录', { companyId: UNGROUPED_COMPANY }).total, 1);
        });
        await backup.restore(backupPath, async () => true);
        await backup.daily(); await backup.daily();
        check('每日备份可重复调用', () => assert.equal(backup.warning, null));
        hub.repo.db.close();
        const reopenedHub = createHub(filename);
        check('关闭并重新打开后所有业务资料持久化', () => {
            assert.equal(reopenedHub.snapshot().projects.length, 2);
            assert.equal(reopenedHub.snapshot().documents.length, 1);
            assert.equal(reopenedHub.snapshot().logs.length, 1);
        });
        reopenedHub.remove({ kind: 'project', id: p1.id, mode: 'trash' });
        reopenedHub.remove({ kind: 'project', id: p1.id, mode: 'purge' });
        check('永久删除项目级联清理资料与帐号，但实际目录保留', () => {
            assert.equal(reopenedHub.snapshot().documents.length, 0);
            assert.equal(reopenedHub.snapshot().logs.length, 0);
            assert.equal(reopenedHub.repo.accountList(p1.id).length, 0);
            assert.throws(() => reopenedHub.accountList(p1.id));
            assert.equal(existsSync(secondaryDir), true);
            assert.equal((reopenedHub.repo.db.pragma('foreign_key_check') as Row[]).length, 0);
        });
        reopenedHub.repo.db.close();
        console.log(`全部 ${passed} 组集成检查通过。`);
    } finally {
        if (hub.repo.db.open) hub.repo.db.close();
        rmSync(folder, { recursive: true, force: true });
    }
}
