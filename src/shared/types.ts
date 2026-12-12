export type EntityKind = 'project' | 'log' | 'milestone' | 'document' | 'todo';
export type Row = Record<string, any>;
export const UNGROUPED_COMPANY = 'ungrouped';
export interface Company {
    id: string;
    name: string;
}
export interface Snapshot {
    projects: Row[];
    companies: Company[];
    paths: Row[];
    logs: Row[];
    milestones: Row[];
    documents: Row[];
    todos: Row[];
    categories: Row[];
    tags: Row[];
    trash: Row[];
    settings: Record<string, any>;
    databasePath: string;
    backupWarning: string | null;
}
export interface SaveInput {
    kind: EntityKind;
    id?: string;
    expectedUpdatedAt?: string;
    data: Row;
    tags: string[];
}
export interface ProjectAccount {
    id: string;
    project_id: string;
    account_name: string;
    password: string;
    notes: string;
    created_at: string;
    updated_at: string;
}
export interface AccountSaveInput {
    id?: string;
    project_id: string;
    account_name: string;
    password: string;
    notes: string;
    expectedUpdatedAt?: string;
}
export interface AccountDeleteInput {
    id: string;
    project_id: string;
    expectedUpdatedAt: string;
}
export interface SearchInput {
    query: string;
    kind?: EntityKind;
    projectId?: string;
    companyId?: string;
    categoryId?: string;
    tagIds: string[];
    page: number;
}
export interface HubApi {
    snapshot(): Promise<Snapshot>;
    save(input: SaveInput): Promise<Row>;
    accountList(projectId: string): Promise<ProjectAccount[]>;
    accountSave(input: AccountSaveInput): Promise<ProjectAccount>;
    accountDelete(input: AccountDeleteInput): Promise<void>;
    pathSave(input: Row): Promise<Row>;
    pathDelete(id: string): Promise<void>;
    chooseDirectory(): Promise<string | null>;
    openPath(id: string): Promise<void>;
    copyPath(id: string): Promise<void>;
    pathCheck(path: string): Promise<boolean>;
    remove(input: { kind: EntityKind; id: string; mode: 'trash' | 'restore' | 'purge' }): Promise<void>;
    taxonomy(input: Row): Promise<string | undefined>;
    moveProjects(input: { projectIds: string[]; companyId: string | null }): Promise<void>;
    search(input: SearchInput): Promise<{ items: Row[]; total: number }>;
    settings(input: Row): Promise<void>;
    backup(): Promise<string | null>;
    restore(): Promise<boolean>;
    rebuildSearch(): Promise<void>;
    openDataDirectory(): Promise<void>;
    setDirty(dirty: boolean): void;
}
declare global {
    interface Window { hub: HubApi }
}
