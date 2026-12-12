import { z } from 'zod';
import { UNGROUPED_COMPANY } from './types';

const id = z.uuid();
const text = z.string().trim().min(1).max(200);
const body = z.string().max(1_000_000).default('');
const date = z.iso.date();
export const kindSchema = z.enum(['project', 'log', 'milestone', 'document', 'todo']);
export const saveSchema = z.object({
    kind: kindSchema,
    id: id.optional(),
    expectedUpdatedAt: z.string().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(30),
    data: z.record(z.string(), z.unknown())
});
export const dataSchemas = {
    project: z.object({
        name: text, description: body,
        status: z.enum(['active', 'paused', 'completed', 'archived']),
        is_pinned: z.union([z.boolean(), z.number().int().min(0).max(1)]).transform(Number),
        path: z.string().max(4096).optional(),
        company_id: id.nullable().optional()
    }),
    log: z.object({
        project_id: id, title: text, body_md: body, occurred_on: date,
        log_type: z.enum(['progress', 'issue', 'decision', 'review']), milestone_id: id.nullable().optional()
    }),
    milestone: z.object({
        project_id: id, title: text, description_md: body,
        status: z.enum(['planned', 'in_progress', 'completed', 'cancelled']), due_date: z.preprocess(value => value === '' ? null : value, date.nullable().optional())
    }),
    document: z.object({ project_id: id, category_id: id, title: text, body_md: body }),
    todo: z.object({
        project_id: id, title: text,
        due_date: z.preprocess(value => value === '' ? null : value, date.nullable().optional()),
        is_done: z.union([z.boolean(), z.number().int().min(0).max(1)]).transform(Number)
    })
};
export const pathSchema = z.object({
    id: id.optional(), project_id: id, label: text,
    absolute_path: z.string().trim().min(1).max(4096),
    is_primary: z.boolean(), expectedUpdatedAt: z.string().optional()
});
export const accountSaveSchema = z.object({
    id: id.optional(), project_id: id, account_name: text,
    password: z.string().min(1).max(4096), notes: z.string().max(10000),
    expectedUpdatedAt: z.string().min(1).optional()
});
export const accountDeleteSchema = z.object({
    id, project_id: id, expectedUpdatedAt: z.string().min(1)
});
export const searchSchema = z.object({
    query: z.string().trim().max(300), kind: kindSchema.optional(), projectId: id.optional(),
    companyId: z.union([id, z.literal(UNGROUPED_COMPANY)]).optional(),
    categoryId: id.optional(), tagIds: z.array(id).max(30), page: z.number().int().min(1).max(100000)
});
export const removeSchema = z.object({ kind: kindSchema, id, mode: z.enum(['trash', 'restore', 'purge']) });
export const taxonomySchema = z.object({
    type: z.enum(['tag', 'category', 'company']), action: z.enum(['save', 'delete']),
    id: id.optional(), name: text.optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    targetId: id.optional()
});
export const moveProjectsSchema = z.object({ projectIds: z.array(id).min(1).max(500), companyId: id.nullable() });
export const settingsSchema = z.object({ theme: z.enum(['light', 'dark', 'sage']).optional() });
export const idSchema = id;
