import { DatabaseSync, backup } from 'node:sqlite';

// 仅供域测试使用；桌面测试仍使用真实 better-sqlite3，不替代原生 ABI 验证。
export default class SqliteAdapter {
    private database: DatabaseSync;
    open = true;
    constructor(filename: string, options?: { readonly?: boolean }) {
        this.database = new DatabaseSync(filename, { readOnly: options?.readonly ?? false });
    }
    prepare(sql: string) { return this.database.prepare(sql); }
    exec(sql: string) { this.database.exec(sql); }
    pragma(sql: string, options?: { simple?: boolean }) {
        const rows = this.database.prepare('PRAGMA ' + sql).all();
        return options?.simple ? rows.length ? Object.values(rows[0])[0] : undefined : rows;
    }
    transaction<T>(work: () => T) {
        return () => {
            this.database.exec('BEGIN IMMEDIATE');
            try { const result = work(); this.database.exec('COMMIT'); return result; }
            catch (error) { this.database.exec('ROLLBACK'); throw error; }
        };
    }
    async backup(filename: string) { await backup(this.database, filename); }
    close() { this.database.close(); this.open = false; }
}
