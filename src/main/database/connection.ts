import Database from 'better-sqlite3';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { migrate, SCHEMA_VERSION } from './migrations';

export function connect(filename: string): Database.Database {
    mkdirSync(dirname(filename), { recursive: true });
    const db = new Database(filename);
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = WAL');
    db.pragma('busy_timeout = 5000');
    const version = Number(db.pragma('user_version', { simple: true }));
    try {
        if (version > SCHEMA_VERSION) throw new Error('数据库版本高于当前应用，请升级应用。');
        migrate(db);
        return db;
    } catch (error) {
        db.close();
        throw error;
    }
}

export async function backupBeforeMigration(filename: string): Promise<string | undefined> {
    if (!existsSync(filename)) return;
    const db = new Database(filename, { readonly: true, fileMustExist: true });
    try {
        const version = Number(db.pragma('user_version', { simple: true }));
        if (version < 1 || version >= SCHEMA_VERSION) return;
        const folder = join(dirname(filename), 'backups');
        mkdirSync(folder, { recursive: true });
        const destination = join(folder, `before-v${SCHEMA_VERSION}-${randomUUID()}.sqlite3`);
        await db.backup(destination);
        return destination;
    } finally {
        db.close();
    }
}
