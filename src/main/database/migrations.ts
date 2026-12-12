import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

export const SCHEMA_VERSION = 4;

export function migrate(db: Database.Database): void {
    const version = Number(db.pragma('user_version', { simple: true }));
    if (version === 0) migrateToV1(db);
    if (version < 2) migrateToV2(db);
    if (version < 3) migrateToV3(db);
    if (version < 4) migrateToV4(db);
}

export function migrateToV1(db: Database.Database): void {
    db.transaction(() => {
        const audit = 'created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT';
        db.exec(`
            CREATE TABLE projects (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('active','paused','completed','archived')),
                is_pinned INTEGER NOT NULL DEFAULT 0, last_opened_at TEXT, ${audit}
            );
            CREATE TABLE project_paths (
                id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                label TEXT NOT NULL, absolute_path TEXT NOT NULL, normalized_path TEXT NOT NULL,
                is_primary INTEGER NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, ${audit}
            );
            CREATE UNIQUE INDEX unique_project_path ON project_paths(project_id,normalized_path) WHERE deleted_at IS NULL;
            CREATE UNIQUE INDEX unique_primary_path ON project_paths(project_id) WHERE is_primary=1 AND deleted_at IS NULL;
            CREATE TABLE milestones (
                id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                title TEXT NOT NULL, description_md TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('planned','in_progress','completed','cancelled')),
                due_date TEXT, completed_at TEXT, ${audit}, UNIQUE(id,project_id)
            );
            CREATE TABLE development_logs (
                id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                milestone_id TEXT, title TEXT NOT NULL, body_md TEXT NOT NULL, occurred_on TEXT NOT NULL,
                log_type TEXT NOT NULL CHECK(log_type IN ('progress','issue','decision','review')), ${audit},
                FOREIGN KEY(milestone_id,project_id) REFERENCES milestones(id,project_id)
            );
            CREATE TABLE document_categories (
                id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL
            );
            CREATE TABLE documents (
                id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                category_id TEXT NOT NULL REFERENCES document_categories(id), title TEXT NOT NULL,
                body_md TEXT NOT NULL, ${audit}
            );
            CREATE TABLE tags (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, normalized_name TEXT NOT NULL UNIQUE,
                color TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
            );
            CREATE TABLE search_items (
                id INTEGER PRIMARY KEY, entity_kind TEXT NOT NULL, entity_id TEXT NOT NULL,
                project_id TEXT NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL,
                UNIQUE(entity_kind,entity_id)
            );
            CREATE VIRTUAL TABLE search_fts USING fts5(title,content,tokenize='trigram');
            CREATE TABLE app_settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL);
        `);
        for (const [table, column, target] of [
            ['project_tags', 'project_id', 'projects'], ['log_tags', 'log_id', 'development_logs'],
            ['milestone_tags', 'milestone_id', 'milestones'], ['document_tags', 'document_id', 'documents']
        ]) {
            db.exec(`CREATE TABLE ${table} (${column} TEXT NOT NULL REFERENCES ${target}(id) ON DELETE CASCADE,
                tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE, PRIMARY KEY(${column},tag_id));`);
        }
        for (const table of ['project_paths', 'milestones', 'development_logs', 'documents']) {
            db.exec(`CREATE INDEX ${table}_project ON ${table}(project_id,deleted_at);`);
        }
        const now = new Date().toISOString();
        ['架构说明', '接口文档', '会议纪要', '其他'].forEach((name, index) => {
            db.prepare('INSERT INTO document_categories VALUES (?,?,?,?,?)').run(randomUUID(), name, index, now, now);
        });
        db.pragma('user_version = 1');
    })();
}

function migrateToV2(db: Database.Database): void {
    db.transaction(() => {
        db.exec(`
            CREATE TABLE companies (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, normalized_name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL
            );
            ALTER TABLE projects ADD COLUMN company_id TEXT REFERENCES companies(id);
            CREATE INDEX projects_company ON projects(company_id);
        `);
        db.pragma('user_version = 2');
    })();
}

function migrateToV3(db: Database.Database): void {
    db.transaction(() => {
        db.exec(`
            CREATE TABLE todos (
                id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                title TEXT NOT NULL, due_date TEXT, is_done INTEGER NOT NULL DEFAULT 0,
                completed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
            );
            CREATE INDEX todos_project ON todos(project_id,deleted_at);
        `);
        db.pragma('user_version = 3');
    })();
}

function migrateToV4(db: Database.Database): void {
    db.transaction(() => {
        db.exec(`
            CREATE TABLE project_accounts (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                account_name TEXT NOT NULL,
                password TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX project_accounts_project ON project_accounts(project_id,updated_at DESC);
        `);
        db.pragma('user_version = 4');
    })();
}
