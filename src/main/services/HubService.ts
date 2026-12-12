import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { win32, isAbsolute, normalize as normalizePath } from 'node:path';
import { HubRepository, tables, tagTables } from '../repositories/HubRepository';
import { SearchService, normalize } from './SearchService';
import { accountDeleteSchema, accountSaveSchema, dataSchemas, idSchema, moveProjectsSchema, pathSchema, removeSchema, saveSchema, taxonomySchema, settingsSchema } from '../../shared/schemas';
import type { AccountDeleteInput, AccountSaveInput, EntityKind, ProjectAccount, Row, SaveInput, Snapshot } from '../../shared/types';

export function directoryExists(path: string): boolean {
    try { return statSync(path).isDirectory(); } catch { return false; }
}
export function canonicalPath(path: string): { absolute: string; normalized: string } {
    const absoluteOnPlatform = process.platform === 'win32'
        ? /^[a-z]:[\\/]/i.test(path) || /^\\\\[^\\/]+[\\/][^\\/]+/.test(path)
        : isAbsolute(path);
    if (path.includes('\0') || !absoluteOnPlatform) throw new Error('请输入含盘符或共享目录的绝对路径。');
    if (/^[a-z]:[^\\/]/i.test(path) || /^\\\\[.?]\\/.test(path)) throw new Error('不支持相对盘符或设备路径。');
    const absolute = process.platform === 'win32' ? win32.normalize(path) : normalizePath(path);
    const root = win32.parse(absolute).root;
    const clean = absolute.length > root.length ? absolute.replace(/[\\/]+$/, '') : absolute;
    return { absolute: clean, normalized: process.platform === 'win32' ? clean.toLowerCase() : clean };
}
export class HubService {
    readonly search: SearchService;
    constructor(public repo: HubRepository, readonly databasePath: string) { this.search = new SearchService(repo); }
    private now(previous?: string): string {
        return new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();
    }
    private activeProject(id: string): Row {
        const project = this.repo.entity('project', id);
        if (!project || project.deleted_at) throw new Error('项目不存在或已在回收站中。');
        return project;
    }
    private checkVersion(old: Row, expected?: string): void {
        if (!expected || expected !== old.updated_at) throw new Error('内容已发生变化，请重新打开后编辑。');
    }
    private transaction<T>(work: () => T): T {
        return this.repo.db.transaction(() => { const result = work(); this.search.rebuild(); return result; })();
    }
    snapshot(backupWarning: string | null = null): Snapshot {
        const projects = this.repo.withTags('project', this.repo.all(
            'SELECT * FROM projects WHERE deleted_at IS NULL ORDER BY is_pinned DESC,updated_at DESC'));
        const children = (kind: EntityKind) => this.repo.withTags(kind, this.repo.all(
            `SELECT c.* FROM ${tables[kind]} c JOIN projects p ON p.id=c.project_id
             WHERE c.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY c.updated_at DESC`));
        const trash = (Object.keys(tables) as EntityKind[]).flatMap(kind => this.repo.all(
            `SELECT *,? AS kind FROM ${tables[kind]} WHERE deleted_at IS NOT NULL`, kind));
        return {
            projects, paths: this.repo.all(`SELECT c.* FROM project_paths c JOIN projects p ON p.id=c.project_id
                WHERE c.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY c.is_primary DESC,c.sort_order`)
                .map(path => ({ ...path, exists: directoryExists(path.absolute_path) })),
            logs: children('log').sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)),
            milestones: children('milestone'), documents: children('document'), todos: children('todo'),
            companies: this.repo.db.prepare('SELECT id,name FROM companies ORDER BY normalized_name').all() as Snapshot['companies'],
            categories: this.repo.all(`SELECT c.*, (SELECT count(*) FROM documents d WHERE d.category_id=c.id) AS document_count
                FROM document_categories c ORDER BY c.sort_order,c.name`),
            tags: this.repo.all('SELECT * FROM tags ORDER BY name'), trash,
            settings: Object.fromEntries(this.repo.all('SELECT * FROM app_settings').map(row => [row.key, JSON.parse(row.value_json)])),
            databasePath: this.databasePath, backupWarning
        };
    }
    save(raw: SaveInput): Row {
        const input = saveSchema.parse(raw);
        const parsed = dataSchemas[input.kind].parse(input.data) as Row;
        return this.transaction(() => {
            const old = input.id ? this.repo.entity(input.kind, input.id) : undefined;
            if (input.id && (!old || old.deleted_at)) throw new Error('内容不存在或已删除。');
            if (old) this.checkVersion(old, input.expectedUpdatedAt);
            const id = input.id ?? randomUUID();
            const now = this.now(old?.updated_at);
            if (input.kind === 'project' && !old && !parsed.company_id) {
                throw new Error('新建项目必须选择所属分组。');
            }
            if (input.kind === 'project' && parsed.company_id === undefined) delete parsed.company_id;
            if (input.kind === 'project' && parsed.company_id && !this.repo.get('SELECT id FROM companies WHERE id=?', parsed.company_id)) {
                throw new Error('所属分组不存在，请重新选择。');
            }
            if (input.kind !== 'project') {
                this.activeProject(parsed.project_id);
                if (old && old.project_id !== parsed.project_id) throw new Error('不支持跨项目移动资料。');
            }
            if (input.kind === 'log' && parsed.milestone_id) {
                const milestone = this.repo.entity('milestone', parsed.milestone_id);
                if (!milestone || milestone.project_id !== parsed.project_id || (milestone.deleted_at && old?.milestone_id !== milestone.id)) {
                    throw new Error('只能关联当前项目中有效的里程碑。');
                }
            }
            if (input.kind === 'milestone') {
                const allowed: Record<string, string[]> = {
                    planned: ['planned', 'in_progress', 'completed', 'cancelled'],
                    in_progress: ['in_progress', 'planned', 'completed', 'cancelled'],
                    completed: ['completed', 'in_progress', 'planned'], cancelled: ['cancelled', 'planned', 'in_progress']
                };
                if (old && !allowed[old.status].includes(parsed.status)) throw new Error('请先重新打开里程碑，再执行此状态变更。');
                parsed.completed_at = parsed.status === 'completed' ? old?.completed_at ?? now : null;
                parsed.due_date ??= null;
            }
            if (input.kind === 'document' && !this.repo.get('SELECT id FROM document_categories WHERE id=?', parsed.category_id)) {
                throw new Error('文档分类不存在。');
            }
            if (input.kind === 'todo') {
                parsed.due_date ??= null;
                parsed.completed_at = parsed.is_done ? old?.completed_at ?? now : null;
            }
            const path = parsed.path; delete parsed.path;
            if (input.kind === 'log') parsed.milestone_id ??= null;
            this.repo.write(tables[input.kind], old ? { ...parsed, updated_at: now }
                : { id, ...parsed, created_at: now, updated_at: now, deleted_at: null }, old ? id : undefined);
            if (input.kind === 'project' && !old) {
                if (!path) throw new Error('新项目至少需要一个目录路径。');
                this.writePath({ project_id: id, label: '主目录', absolute_path: path, is_primary: true });
            }
            this.saveTags(input.kind, id, input.tags);
            return this.repo.withTags(input.kind, [this.repo.entity(input.kind, id)!])[0];
        });
    }
    accountList(projectId: string): ProjectAccount[] {
        const id = idSchema.parse(projectId);
        this.activeProject(id);
        return this.repo.accountList(id);
    }
    accountSave(raw: AccountSaveInput): ProjectAccount {
        const input = accountSaveSchema.parse(raw);
        return this.repo.db.transaction(() => {
            this.activeProject(input.project_id);
            const old = input.id ? this.repo.accountById(input.id) : undefined;
            if (input.id && !old) throw new Error('帐号不存在或已删除。');
            if (old) {
                if (old.project_id !== input.project_id) throw new Error('不支持跨项目编辑帐号。');
                this.checkVersion(old, input.expectedUpdatedAt);
            }
            const now = this.now(old?.updated_at);
            const account: ProjectAccount = {
                id: input.id ?? randomUUID(), project_id: input.project_id,
                account_name: input.account_name, password: input.password, notes: input.notes,
                created_at: old?.created_at ?? now, updated_at: now
            };
            if (old) {
                if (!this.repo.accountUpdate(account, old.updated_at)) throw new Error('内容已发生变化，请重新打开后编辑。');
            } else this.repo.accountInsert(account);
            return account;
        })();
    }
    accountDelete(raw: AccountDeleteInput): void {
        const input = accountDeleteSchema.parse(raw);
        this.repo.db.transaction(() => {
            this.activeProject(input.project_id);
            const old = this.repo.accountById(input.id);
            if (!old) throw new Error('帐号不存在或已删除。');
            if (old.project_id !== input.project_id) throw new Error('不支持跨项目删除帐号。');
            this.checkVersion(old, input.expectedUpdatedAt);
            if (!this.repo.accountDelete(old.id, input.project_id, input.expectedUpdatedAt)) {
                throw new Error('内容已发生变化，请重新打开后编辑。');
            }
        })();
    }
    private saveTags(kind: EntityKind, id: string, names: string[]): void {
        const mapping = tagTables[kind];
        if (!mapping) return;
        const [table, column] = mapping;
        this.repo.run(`DELETE FROM ${table} WHERE ${column}=?`, id);
        for (const name of new Set(names.map(name => name.trim().normalize('NFKC')))) {
            const normalized = normalize(name);
            let tag = this.repo.get('SELECT id FROM tags WHERE normalized_name=?', normalized);
            if (!tag) {
                const now = this.now(); tag = { id: randomUUID() };
                this.repo.run('INSERT INTO tags VALUES (?,?,?,?,?,?)', tag.id, name, normalized, '#3659D9', now, now);
            }
            this.repo.run(`INSERT OR IGNORE INTO ${table} VALUES (?,?)`, id, tag.id);
        }
    }
    private writePath(raw: Row): Row {
        const input = pathSchema.parse(raw);
        this.activeProject(input.project_id);
        const old = input.id ? this.repo.get('SELECT * FROM project_paths WHERE id=? AND deleted_at IS NULL', input.id) : undefined;
        if (input.id && !old) throw new Error('路径不存在。');
        if (old) {
            this.checkVersion(old, input.expectedUpdatedAt);
            if (old.project_id !== input.project_id) throw new Error('不支持跨项目移动路径。');
        }
        const path = canonicalPath(input.absolute_path);
        if (this.repo.get('SELECT id FROM project_paths WHERE project_id=? AND normalized_path=? AND deleted_at IS NULL AND id<>?',
            input.project_id, path.normalized, input.id ?? '')) throw new Error('此项目已登记该路径。');
        const primary = input.is_primary || !this.repo.get(
            'SELECT id FROM project_paths WHERE project_id=? AND is_primary=1 AND deleted_at IS NULL AND id<>?', input.project_id, input.id ?? '');
        if (primary) this.repo.run('UPDATE project_paths SET is_primary=0 WHERE project_id=?', input.project_id);
        const now = this.now(old?.updated_at), id = input.id ?? randomUUID();
        const data = { project_id: input.project_id, label: input.label, absolute_path: path.absolute,
            normalized_path: path.normalized, is_primary: Number(primary), updated_at: now };
        this.repo.write('project_paths', old ? data : { id, ...data, created_at: now, deleted_at: null }, old ? id : undefined);
        return this.repo.get('SELECT * FROM project_paths WHERE id=?', id)!;
    }
    pathSave(input: Row): Row { return this.transaction(() => this.writePath(input)); }
    pathDelete(id: string): void {
        this.transaction(() => {
            const old = this.repo.get('SELECT * FROM project_paths WHERE id=? AND deleted_at IS NULL', id);
            if (!old) throw new Error('路径不存在。');
            this.activeProject(old.project_id);
            const others = this.repo.all('SELECT * FROM project_paths WHERE project_id=? AND id<>? AND deleted_at IS NULL', old.project_id, id);
            if (!others.length) throw new Error('请先登记替代路径，不能移除最后一个路径。');
            this.repo.run('UPDATE project_paths SET deleted_at=?,is_primary=0 WHERE id=?', this.now(), id);
            if (old.is_primary) this.repo.run('UPDATE project_paths SET is_primary=1 WHERE id=?', others[0].id);
        });
    }
    pathById(id: string): Row {
        const row = this.repo.get(`SELECT c.* FROM project_paths c JOIN projects p ON p.id=c.project_id
            WHERE c.id=? AND c.deleted_at IS NULL AND p.deleted_at IS NULL`, id);
        if (!row) throw new Error('路径不存在或项目已删除。');
        return row;
    }
    remove(raw: { kind: EntityKind; id: string; mode: 'trash' | 'restore' | 'purge' }): void {
        const input = removeSchema.parse(raw);
        this.transaction(() => {
            const old = this.repo.entity(input.kind, input.id);
            if (!old) throw new Error('内容不存在。');
            if (input.mode !== 'trash' && !old.deleted_at) throw new Error('请先移入回收站。');
            if (input.mode === 'trash' && old.deleted_at) throw new Error('内容已在回收站中。');
            if (input.kind !== 'project' && input.mode !== 'purge') this.activeProject(old.project_id);
            if (input.mode === 'purge') {
                if (input.kind === 'milestone') this.repo.run('UPDATE development_logs SET milestone_id=NULL,updated_at=? WHERE milestone_id=?', this.now(), input.id);
                if (input.kind === 'project') this.repo.run('UPDATE development_logs SET milestone_id=NULL WHERE project_id=?', input.id);
                this.repo.run(`DELETE FROM ${tables[input.kind]} WHERE id=?`, input.id);
            } else this.repo.run(`UPDATE ${tables[input.kind]} SET deleted_at=?,updated_at=? WHERE id=?`,
                input.mode === 'restore' ? null : this.now(), this.now(old.updated_at), input.id);
        });
    }
    moveProjects(raw: unknown): void {
        const { projectIds, companyId } = moveProjectsSchema.parse(raw);
        this.repo.db.transaction(() => {
            if (companyId && !this.repo.get('SELECT id FROM companies WHERE id=?', companyId)) {
                throw new Error('目标分组不存在，请重新选择。');
            }
            const projects = [...new Set(projectIds)].map(id => this.activeProject(id));
            for (const project of projects) {
                if (project.company_id === companyId) continue;
                this.repo.run('UPDATE projects SET company_id=?,updated_at=? WHERE id=?',
                    companyId, this.now(project.updated_at), project.id);
            }
        })();
    }
    taxonomy(raw: Row): string | undefined {
        const input = taxonomySchema.parse(raw);
        if (input.type === 'company') {
            this.saveCompany(input);
            return;
        }
        return this.transaction(() => {
            const table = input.type === 'tag' ? 'tags' : 'document_categories';
            const old = input.id ? this.repo.get(`SELECT * FROM ${table} WHERE id=?`, input.id) : undefined;
            if (input.id && !old) throw new Error('分类或标签不存在。');
            if (input.action === 'delete') {
                if (!old) throw new Error('请选择要删除的项目。');
                if (input.type === 'category') this.moveCategorizedDocuments(old.id, input.targetId);
                this.repo.run(`DELETE FROM ${table} WHERE id=?`, input.id);
            } else {
                if (!input.name?.trim()) throw new Error('名称不能为空。');
                if (input.type === 'tag' && input.name.trim().normalize('NFKC').length > 40) throw new Error('标签最多 40 个字符。');
                const now = this.now(old?.updated_at);
                const data: Row = { name: input.name.trim().normalize('NFKC'), updated_at: now };
                if (input.type === 'tag') { data.normalized_name = normalize(data.name); data.color = input.color ?? old?.color ?? '#3659D9'; }
                const id = input.id ?? randomUUID();
                this.repo.write(table, old ? data : { id, ...data, created_at: now }, input.id);
                return id;
            }
        });
    }
    private moveCategorizedDocuments(sourceId: string, targetId?: string): void {
        const documents = this.repo.all('SELECT id,updated_at FROM documents WHERE category_id=?', sourceId);
        if (!documents.length) return;
        if (!targetId || targetId === sourceId || !this.repo.get('SELECT id FROM document_categories WHERE id=?', targetId)) {
            throw new Error('此分类下还有文档，请选择有效的迁移目标。');
        }
        for (const document of documents) {
            this.repo.run('UPDATE documents SET category_id=?,updated_at=? WHERE id=?',
                targetId, this.now(document.updated_at), document.id);
        }
    }
    private saveCompany(input: { action: 'save' | 'delete'; id?: string; name?: string }): void {
        this.repo.db.transaction(() => {
            const old = input.id ? this.repo.get('SELECT * FROM companies WHERE id=?', input.id) : undefined;
            if (input.id && !old) throw new Error('项目分组不存在。');
            if (input.action === 'delete') {
                if (!old) throw new Error('请选择项目分组。');
                const projects = this.repo.all('SELECT id,updated_at FROM projects WHERE company_id=?', old.id);
                for (const project of projects) {
                    this.repo.run('UPDATE projects SET company_id=NULL,updated_at=? WHERE id=?',
                        this.now(project.updated_at), project.id);
                }
                this.repo.run('DELETE FROM companies WHERE id=?', old.id);
                return;
            }
            const name = input.name?.normalize('NFKC').trim();
            if (!name || name.length > 100) throw new Error('分组名称须为 1 至 100 个字符。');
            const updated_at = this.now(old?.updated_at);
            const data = { name, normalized_name: normalize(name), updated_at };
            this.repo.write('companies', old ? data : { id: randomUUID(), ...data, created_at: updated_at }, input.id);
        })();
    }
    settings(raw: Row): void {
        const input = settingsSchema.parse(raw);
        this.repo.db.transaction(() => Object.entries(input).forEach(([key, value]) => this.repo.run(
            'INSERT INTO app_settings VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
            key, JSON.stringify(value), this.now())))();
    }
}
