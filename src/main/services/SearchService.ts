import { HubRepository, tables, tagTables } from '../repositories/HubRepository';
import { searchSchema } from '../../shared/schemas';
import { UNGROUPED_COMPANY, type EntityKind, type SearchInput, type Row } from '../../shared/types';

export const normalize = (value: string): string => value.normalize('NFKC').toLowerCase();
export class SearchService {
    constructor(private repo: HubRepository) {}
    rebuild(): void {
        this.repo.run('DELETE FROM search_items');
        this.repo.run('DELETE FROM search_fts');
        for (const kind of Object.keys(tables) as EntityKind[]) {
            const rows = this.repo.all(kind === 'project'
                ? 'SELECT * FROM projects WHERE deleted_at IS NULL'
                : `SELECT c.* FROM ${tables[kind]} c JOIN projects p ON p.id=c.project_id
                   WHERE c.deleted_at IS NULL AND p.deleted_at IS NULL`);
            for (const row of rows) this.index(kind, row);
        }
    }
    private index(kind: EntityKind, row: Row): void {
        let content = String(row.description ?? row.description_md ?? row.body_md ?? (kind === 'todo' ? `截止日期 ${row.due_date ?? '未设置'}` : ''));
        if (kind === 'project') content += '\n' + this.repo.all(
            'SELECT label,absolute_path FROM project_paths WHERE project_id=? AND deleted_at IS NULL', row.id
        ).map(path => `${path.label} ${path.absolute_path}`).join('\n');
        const title = normalize(String(row.name ?? row.title));
        content = normalize(content.replace(/[#*`>]/g, ''));
        const id = this.repo.run('INSERT INTO search_items(entity_kind,entity_id,project_id,title,content) VALUES (?,?,?,?,?)',
            kind, row.id, kind === 'project' ? row.id : row.project_id, title, content).lastInsertRowid;
        this.repo.run('INSERT INTO search_fts(rowid,title,content) VALUES (?,?,?)', id, title, content);
    }
    search(raw: SearchInput): { items: Row[]; total: number } {
        const input = searchSchema.parse(raw);
        const query = normalize(input.query);
        const where: string[] = [];
        const args: any[] = [];
        if (query) {
            if ([...query].length >= 3 && /^[\p{L}\p{N}\s]+$/u.test(query)) {
                where.push('s.id IN (SELECT rowid FROM search_fts WHERE search_fts MATCH ?)');
                args.push(`"${query.replaceAll('"', '""')}"`);
            } else { where.push('(instr(s.title,?)>0 OR instr(s.content,?)>0)'); args.push(query, query); }
        }
        if (input.kind) { where.push('s.entity_kind=?'); args.push(input.kind); }
        if (input.projectId) { where.push('s.project_id=?'); args.push(input.projectId); }
        if (input.companyId === UNGROUPED_COMPANY) where.push('p.company_id IS NULL');
        else if (input.companyId) { where.push('p.company_id=?'); args.push(input.companyId); }
        if (input.categoryId) {
            where.push("s.entity_kind='document' AND s.entity_id IN (SELECT id FROM documents WHERE category_id=?)");
            args.push(input.categoryId);
        }
        for (const tagId of input.tagIds) {
            where.push('(' + (Object.entries(tagTables) as [EntityKind, [string, string]][]).map(([kind, [table, column]]) => {
                args.push(kind, tagId);
                return `(s.entity_kind=? AND EXISTS(SELECT 1 FROM ${table} WHERE ${column}=s.entity_id AND tag_id=?))`;
            }).join(' OR ') + ')');
        }
        const condition = where.length ? ' WHERE ' + where.join(' AND ') : '';
        const source = 'FROM search_items s JOIN projects p ON p.id=s.project_id';
        const total = Number(this.repo.get(`SELECT count(*) AS count ${source}${condition}`, ...args)?.count);
        const rows = this.repo.all(`SELECT s.*,p.name AS project_name,c.name AS company_name ${source}
            LEFT JOIN companies c ON c.id=p.company_id${condition} ORDER BY s.id DESC LIMIT 20 OFFSET ?`,
            ...args, (input.page - 1) * 20);
        return { items: rows.map(row => {
            const position = query ? row.content.indexOf(query) : 0;
            return { ...row, content: row.content.slice(Math.max(0, position - 50), Math.max(0, position - 50) + 240) };
        }), total };
    }
}
