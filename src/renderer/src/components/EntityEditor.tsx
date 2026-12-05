import { useEffect, useRef, useState } from 'react';
import { Button, Form, Input, Modal, Select, Switch, Tabs, Alert } from 'antd';
import type { EntityKind, Row, Snapshot } from '../../../shared/types';
import { Markdown } from './Markdown';
import { copy, labels, logTemplates } from '../locales/zh-CN';

interface Props {
    kind: EntityKind; row?: Row; projectId?: string; snapshot: Snapshot;
    defaultCompanyId?: string; availableProjects?: Row[];
    onClose: () => void; onSaved: () => Promise<void>; onError: (error: unknown) => void;
}
export function EntityEditor({ kind, row, projectId, snapshot, defaultCompanyId, availableProjects,
    onClose, onSaved, onError }: Props) {
    const [form] = Form.useForm();
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false);
    const [pathExists, setPathExists] = useState<boolean | null>(null);
    const [preview, setPreview] = useState(false);
    const [addingCategory, setAddingCategory] = useState(false);
    const [categoryName, setCategoryName] = useState('');
    const [categoryError, setCategoryError] = useState('');
    const [categoryBusy, setCategoryBusy] = useState(false);
    const categoryButton = useRef<HTMLButtonElement>(null);
    const closeCategory = () => {
        setAddingCategory(false);
        categoryButton.current?.focus();
    };
    const addCategory = async () => {
        if (categoryBusy || !categoryName.trim()) return;
        setCategoryBusy(true); setCategoryError('');
        try {
            const id = await window.hub.taxonomy({ type: 'category', action: 'save', name: categoryName.trim() });
            if (!id) throw new Error(copy.error);
            await onSaved();
            form.setFieldValue('category_id', id);
            setDirty(true); closeCategory();
        } catch (error) { setCategoryError(error instanceof Error ? error.message : String(error)); }
        finally { setCategoryBusy(false); }
    };
    const bodyKey = kind === 'milestone' ? 'description_md' : 'body_md';
    const body = Form.useWatch(bodyKey, form) ?? '';
    const currentProject = Form.useWatch('project_id', form) ?? projectId;
    const projects = row || projectId ? snapshot.projects : availableProjects ?? snapshot.projects;
    const initial = {
        project_id: projectId ?? projects[0]?.id,
        company_id: defaultCompanyId ?? null,
        status: kind === 'project' ? 'active' : 'planned', is_pinned: false,
        occurred_on: new Date().toLocaleDateString('sv-SE'), log_type: 'progress',
        due_date: null, is_done: false, category_id: snapshot.categories[0]?.id, ...row,
        tags: row?.tags?.map((tag: Row) => tag.name) ?? []
    };
    useEffect(() => { window.hub.setDirty(dirty); return () => window.hub.setDirty(false); }, [dirty]);
    const close = () => {
        if (categoryBusy) return;
        if (addingCategory) { closeCategory(); return; }
        if (!dirty) { onClose(); return; }
        Modal.confirm({ title: '保留未保存的修改？', content: '可以继续编辑并保存，或放弃本次修改。',
            okText: '继续编辑', cancelText: '放弃修改', onCancel: onClose });
    };
    const save = async () => {
        if (savingRef.current || addingCategory) return;
        try {
            const values = await form.validateFields();
            if (kind === 'project' && !row && !await window.hub.pathCheck(values.path)) {
                const accept = await new Promise<boolean>(resolve => Modal.confirm({ title: '目录当前不存在',
                    content: '仍可保存该路径；实际目录恢复前无法打开。', okText: '仍然登记', cancelText: '返回修改',
                    onOk: () => resolve(true), onCancel: () => resolve(false) }));
                if (!accept) return;
            }
            savingRef.current = true; setSaving(true);
            await window.hub.save({ kind, id: row?.id, expectedUpdatedAt: row?.updated_at, data: values, tags: values.tags ?? [] });
            setDirty(false); await onSaved(); onClose();
        } catch (error) {
            if (!(error && typeof error === 'object' && 'errorFields' in error)) onError(error);
        } finally { savingRef.current = false; setSaving(false); }
    };
    useEffect(() => {
        const listener = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); }
        };
        document.addEventListener('keydown', listener);
        return () => document.removeEventListener('keydown', listener);
    });
    const projectOptions = projects.map(project => ({ value: project.id, label: project.name }));
    return <Modal open title={`${row ? '编辑' : '新建'}${labels[kind]}`} width={kind === 'project' ? 640 : kind === 'log' ? 780 : 900}
        className={`entity-editor-modal entity-editor-${kind}`} onCancel={close} mask={{ closable: false }} footer={<><Button onClick={close}>取消</Button><Button type="primary" loading={saving} onClick={() => void save()}>保存 · Ctrl+S</Button></>}>
        <Form form={form} layout="vertical" initialValues={initial} onValuesChange={() => setDirty(true)}>
            {kind !== 'project' && <Form.Item className={kind === 'log' ? 'editor-project-field' : undefined} name="project_id" label="所属项目" rules={[{ required: true }]}>
                <Select disabled={Boolean(row || projectId)} options={projectOptions} onChange={() => form.setFieldValue('milestone_id', null)} />
            </Form.Item>}
            <Form.Item className={kind === 'log' ? 'editor-title-field' : undefined} name={kind === 'project' ? 'name' : 'title'} label={kind === 'project' ? '项目名称' : kind === 'todo' ? copy.todoTitle : '标题'} rules={[{ required: true, whitespace: true }, { max: 200 }]}>
                <Input autoFocus placeholder={kind === 'project' ? '例如：电商管理系统' : kind === 'todo' ? '例如：完成后端接口联调' : '为这条内容写一个清晰的标题'} />
            </Form.Item>
            {kind === 'todo' && <div className="form-grid">
                <Form.Item name="due_date" label={copy.todoDueDate}>
                    <Input type="date" />
                </Form.Item>
                <Form.Item name="is_done" label={copy.todoDone} valuePropName="checked">
                    <Switch />
                </Form.Item>
            </div>}
            {kind === 'project' ? <>
                <Form.Item name="company_id" label={copy.projectCompany} rules={!row ? [{ required: true, message: '请选择所属分组。' }] : undefined}>
                    <Select allowClear={Boolean(row)} virtual={false} placeholder="请选择所属分组" aria-label={copy.projectCompany}
                        options={snapshot.companies.map(company => ({ value: company.id, label: company.name }))} />
                </Form.Item>
                {!row && <Form.Item label="主目录" required><div className="input-action"><Form.Item name="path" noStyle rules={[{ required: true, whitespace: true }]}>
                    <Input placeholder="E:\workspace\my-project" onBlur={() => void window.hub.pathCheck(form.getFieldValue('path') ?? '').then(setPathExists)} />
                </Form.Item><Button onClick={async () => { try { const path = await window.hub.chooseDirectory(); if (path) { form.setFieldValue('path', path); setDirty(true); setPathExists(true); } } catch (e) { onError(e); } }}>选择目录</Button></div>
                    {pathExists === false && <Alert className="field-alert" type="warning" title="目录不存在，可以登记后重新定位。" />}
                    {snapshot.paths.some(path => path.absolute_path.toLowerCase() === String(form.getFieldValue('path') ?? '').toLowerCase()) && <p className="muted">其他项目也使用此路径，请确认是否需要共用。</p>}
                </Form.Item>}
                <Form.Item name="description" label="项目说明"><Input.TextArea rows={3} maxLength={1000000} placeholder="记录项目用途、技术栈或需要记住的事项" /></Form.Item>
                <div className="form-grid"><Form.Item name="status" label="项目状态"><Select options={['active','paused','completed','archived'].map(value => ({ value, label: labels[value] }))} /></Form.Item>
                    <Form.Item name="is_pinned" label="置顶项目" valuePropName="checked"><Switch /></Form.Item></div>
            </> : <>
                {kind === 'log' && !row && <Form.Item className="editor-template-field" label="快速模板">
                    <Select aria-label="快速模板" placeholder="选择模板填充标题和正文" allowClear
                        options={logTemplates.map(template => ({ value: template.type, label: labels[template.type] }))}
                        onChange={value => {
                            const template = logTemplates.find(item => item.type === value);
                            if (!template) return;
                            form.setFieldsValue({ log_type: template.type, title: template.title, body_md: template.body });
                            setDirty(true);
                        }} />
                </Form.Item>}
                {kind === 'log' && <div className="form-grid editor-log-meta"><Form.Item name="occurred_on" label="记录日期" rules={[{ required: true }]}><Input type="date" /></Form.Item>
                    <Form.Item name="log_type" label="记录类型"><Select options={['progress','issue','decision','review'].map(value => ({ value, label: labels[value] }))} /></Form.Item>
                    <Form.Item name="milestone_id" label="关联里程碑"><Select allowClear placeholder="可选，同项目里程碑" options={snapshot.milestones.filter(m => m.project_id === currentProject).map(m => ({ value: m.id, label: m.title }))} /></Form.Item></div>}
                {kind === 'milestone' && <div className="form-grid"><Form.Item name="status" label="状态"><Select options={['planned','in_progress','completed','cancelled'].map(value => ({ value, label: labels[value] }))} /></Form.Item>
                    <Form.Item name="due_date" label="计划日期"><Input type="date" /></Form.Item></div>}
                {kind === 'document' && <>
                    <Form.Item label={copy.documentCategories} htmlFor="category_id" required>
                        <div className="input-action">
                            <Form.Item name="category_id" noStyle rules={[{ required: true }]}>
                                <Select aria-label={copy.documentCategories} style={{ flex: 1 }}
                                    options={snapshot.categories.map(c => ({ value: c.id, label: c.name }))} />
                            </Form.Item>
                            <Button ref={categoryButton} aria-expanded={addingCategory} onClick={() => {
                                if (addingCategory) return;
                                setCategoryName(''); setCategoryError(''); setAddingCategory(true);
                            }}>{copy.addCategory}</Button>
                        </div>
                    </Form.Item>
                    {addingCategory && <section className="panel category-inline" aria-label={copy.addCategory}>
                        <label htmlFor="inline-category-name">{copy.categoryName}</label>
                        <div className="input-action">
                            <Input id="inline-category-name" autoFocus maxLength={200} value={categoryName}
                                aria-describedby={categoryError ? 'inline-category-error' : undefined}
                                onChange={event => setCategoryName(event.target.value)} onPressEnter={event => {
                                    event.preventDefault(); void addCategory();
                                }} />
                            <Button disabled={categoryBusy} onClick={closeCategory}>{copy.cancel}</Button>
                            <Button type="primary" disabled={!categoryName.trim()} loading={categoryBusy}
                                onClick={() => void addCategory()}>{copy.save}</Button>
                        </div>
                        {categoryError && <div id="inline-category-error"><Alert type="error" title={categoryError} /></div>}
                    </section>}
                </>}
                {kind !== 'todo' && <>
                    <Tabs activeKey={preview ? 'preview' : 'edit'} onChange={key => setPreview(key === 'preview')} items={[{ key: 'edit', label: 'Markdown 编辑' }, { key: 'preview', label: '阅读预览' }]} />
                    <div className={preview ? 'editor-preview' : 'editor-columns'}>
                        <Form.Item name={bodyKey} hidden={preview}><Input.TextArea rows={kind === 'log' ? 8 : 12} className="code-input" placeholder="支持 Markdown。记录背景、过程和结论…" maxLength={1000000} /></Form.Item>
                        <div className="preview-pane"><Markdown body={body} /></div>
                    </div>
                </>}
            </>}
            {kind !== 'todo' && <Form.Item className={kind === 'log' ? 'editor-tags-field' : undefined} name="tags" label="标签"><Select mode="tags" placeholder="输入标签后按 Enter，可添加多个" options={snapshot.tags.map(tag => ({ value: tag.name, label: tag.name }))} /></Form.Item>}
        </Form>
    </Modal>;
}
