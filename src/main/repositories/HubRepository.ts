import type Database from 'better-sqlite3';
import type { EntityKind, ProjectAccount, Row } from '../../shared/types';

export const tables: Record<EntityKind, string> = {
    project: 'projects', log: 'development_logs', milestone: 'milestones', document: 'documents', todo: 'todos'
};
export const tagTables: Partial<Record<EntityKind, [string, string]>> = {
    project: ['project_tags', 'project_id'], log: ['log_tags', 'log_id'],
    milestone: ['milestone_tags', 'milestone_id'], document: ['document_tags', 'document_id']
};
export class HubRepository {
    constructor(public db: Database.Database) {}
    all(sql: string, ...args: any[]): Row[] { return this.db.prepare(sql).all(...args) as Row[]; }
    get(sql: string, ...args: any[]): Row | undefined { return this.db.prepare(sql).get(...args) as Row | undefined; }
    run(sql: string, ...args: any[]): Database.RunResult { return this.db.prepare(sql).run(...args); }
    entity(kind: EntityKind, id: string): Row | undefined {
        return this.get(`SELECT * FROM ${tables[kind]} WHERE id=?`, id);
    }
    write(table: string, data: Row, id?: string): void {
        const keys = Object.keys(data);
        if (id) this.run(`UPDATE ${table} SET ${keys.map(key => `${key}=?`).join(',')} WHERE id=?`, ...Object.values(data), id);
        else this.run(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, ...Object.values(data));
    }
    accountList(projectId: string): ProjectAccount[] {
        return this.db.prepare('SELECT * FROM project_accounts WHERE project_id=? ORDER BY updated_at DESC,id')
            .all(projectId) as ProjectAccount[];
    }
    accountById(id: string): ProjectAccount | undefined {
        return this.db.prepare('SELECT * FROM project_accounts WHERE id=?').get(id) as ProjectAccount | undefined;
    }
    accountInsert(account: ProjectAccount): void {
        this.run(`INSERT INTO project_accounts(id,project_id,account_name,password,notes,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?)`, account.id, account.project_id, account.account_name, account.password,
            account.notes, account.created_at, account.updated_at);
    }
    accountUpdate(account: ProjectAccount, expectedUpdatedAt: string): number {
        return this.run(`UPDATE project_accounts SET account_name=?,password=?,notes=?,updated_at=?
            WHERE id=? AND project_id=? AND updated_at=?`, account.account_name, account.password, account.notes,
            account.updated_at, account.id, account.project_id, expectedUpdatedAt).changes;
    }
    accountDelete(id: string, projectId: string, expectedUpdatedAt: string): number {
        return this.run('DELETE FROM project_accounts WHERE id=? AND project_id=? AND updated_at=?',
            id, projectId, expectedUpdatedAt).changes;
    }
    withTags(kind: EntityKind, rows: Row[]): Row[] {
        const mapping = tagTables[kind];
        if (!mapping) return rows;
        const [table, column] = mapping;
        return rows.map(row => ({ ...row, tags: this.all(
            `SELECT t.* FROM tags t JOIN ${table} a ON t.id=a.tag_id WHERE a.${column}=? ORDER BY t.name`, row.id
        ) }));
    }
}
