import Database from 'better-sqlite3';
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { connect } from '../database/connection';
import { SCHEMA_VERSION } from '../database/migrations';
import { HubRepository } from '../repositories/HubRepository';
import { HubService } from './HubService';
import type { Row } from '../../shared/types';

export class BackupService {
    busy = false;
    warning: string | null = null;
    constructor(private hub: HubService) {}
    private get folder(): string { return join(dirname(this.hub.databasePath), 'backups'); }
    async backup(target: string): Promise<void> {
        if (target.toLowerCase() === this.hub.databasePath.toLowerCase()) throw new Error('不能覆盖正在使用的数据库。');
        await this.hub.repo.db.backup(target);
    }
    async daily(): Promise<void> {
        try {
            mkdirSync(this.folder, { recursive: true });
            const date = new Date().toLocaleDateString('sv-SE');
            const filename = join(this.folder, `daily-${date}.sqlite3`);
            if (!existsSync(filename)) await this.backup(filename);
            const files = readdirSync(this.folder).filter(name => /^daily-\d{4}-\d{2}-\d{2}\.sqlite3$/.test(name)).sort().reverse();
            for (const file of files.slice(7)) rmSync(join(this.folder, file));
            this.warning = null;
        } catch (error) { this.warning = `自动备份失败：${error instanceof Error ? error.message : '未知错误'}`; }
    }
    inspect(filename: string): Row {
        const db = new Database(filename, { readonly: true, fileMustExist: true });
        try {
            const version = Number(db.pragma('user_version', { simple: true }));
            if (version < 1 || version > SCHEMA_VERSION) throw new Error('备份版本不受支持。');
            if (version >= 2) {
                db.prepare('SELECT id,name,normalized_name FROM companies LIMIT 1').all();
                db.prepare('SELECT company_id FROM projects LIMIT 1').all();
            }
            if (version >= 3) db.prepare('SELECT id,project_id,title,due_date,is_done,completed_at FROM todos LIMIT 1').all();
            if (version >= 4) db.prepare('SELECT id,project_id,account_name,password,notes,created_at,updated_at FROM project_accounts LIMIT 1').all();
            if (db.pragma('integrity_check', { simple: true }) !== 'ok' || (db.pragma('foreign_key_check') as Row[]).length) throw new Error('备份完整性检查失败。');
            const tables = ['projects','project_paths','milestones','development_logs','documents','document_categories','tags',
                'project_tags','log_tags','milestone_tags','document_tags','search_items','search_fts','app_settings'];
            if (version >= 2) tables.push('companies');
            if (version >= 3) tables.push('todos');
            if (version >= 4) tables.push('project_accounts');
            for (const table of tables) db.prepare(`SELECT * FROM ${table} LIMIT 1`).all();
            db.prepare('SELECT id,name,description,status,is_pinned,created_at,updated_at,deleted_at FROM projects LIMIT 1').all();
            db.prepare('SELECT id,project_id,absolute_path,normalized_path,is_primary FROM project_paths LIMIT 1').all();
            db.prepare('SELECT id,project_id,milestone_id,title,body_md,occurred_on,log_type FROM development_logs LIMIT 1').all();
            db.prepare('SELECT id,project_id,category_id,title,body_md FROM documents LIMIT 1').all();
            db.prepare('SELECT id,project_id,title,description_md,status,completed_at FROM milestones LIMIT 1').all();
            const count = (table: string) => Number((db.prepare(`SELECT count(*) AS count FROM ${table}`).get() as Row).count);
            const summary: Row = {
                projects: count('projects'), paths: count('project_paths'), logs: count('development_logs'),
                milestones: count('milestones'), documents: count('documents'), todos: version >= 3 ? count('todos') : 0,
                accounts: version >= 4 ? count('project_accounts') : 0, tags: count('tags'),
                categories: count('document_categories'), companies: version >= 2 ? count('companies') : 0,
                trash: ['projects', 'milestones', 'development_logs', 'documents', ...(version >= 3 ? ['todos'] : [])]
                    .reduce((total, table) => total + Number((db.prepare(`SELECT count(*) AS count FROM ${table} WHERE deleted_at IS NOT NULL`).get() as Row).count), 0)
            };
            return summary;
        } finally { db.close(); }
    }
    async restore(filename: string, confirm: (summary: Row) => Promise<boolean>): Promise<boolean> {
        if (this.busy) throw new Error('正在恢复，请稍后。');
        this.busy = true;
        const target = this.hub.databasePath;
        const staged = join(dirname(target), `restore-${randomUUID()}.sqlite3`);
        const rollback = join(dirname(target), `rollback-${randomUUID()}.sqlite3`);
        let closed = false;
        try {
            copyFileSync(filename, staged);
            const summary = this.inspect(staged);
            if (!await confirm(summary)) return false;
            mkdirSync(this.folder, { recursive: true });
            await this.backup(join(this.folder, `before-restore-${Date.now()}.sqlite3`));
            this.hub.repo.db.pragma('wal_checkpoint(TRUNCATE)');
            this.hub.repo.db.close(); closed = true;
            renameSync(target, rollback);
            for (const suffix of ['-wal', '-shm']) rmSync(target + suffix, { force: true });
            renameSync(staged, target);
            const db = connect(target);
            this.hub.repo.db = db;
            db.transaction(() => this.hub.search.rebuild())();
            closed = false;
            try { rmSync(rollback, { force: true }); }
            catch { this.warning = '恢复已成功，但临时回滚快照未能清理，可在数据目录中查看。'; }
            return true;
        } catch (error) {
            if (closed) {
                if (this.hub.repo.db.open) this.hub.repo.db.close();
                if (existsSync(rollback)) {
                    for (const suffix of ['', '-wal', '-shm']) rmSync(target + suffix, { force: true });
                    renameSync(rollback, target);
                }
                this.hub.repo.db = connect(target);
            }
            throw error;
        } finally {
            rmSync(staged, { force: true });
            this.busy = false;
        }
    }
}
export function createHub(filename: string): HubService {
    return new HubService(new HubRepository(connect(filename)), filename);
}
