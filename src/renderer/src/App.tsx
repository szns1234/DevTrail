import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, ConfigProvider, Empty, Input, Modal, Pagination, Select, Spin, Tabs, Tag, theme as antTheme } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { ArrowLeft, ArrowUpRight, BookOpen, Check, ChevronRight, Clock3, Copy, FileText, Folder, FolderOpen, LayoutGrid, MapPin, Moon, MoreHorizontal, Pin, Plus, Search as SearchIcon, Settings2, ShieldCheck, Sun, Tag as TagIcon, Target, Trash2 } from 'lucide-react';
import { UNGROUPED_COMPANY, type EntityKind, type Row, type Snapshot } from '../../shared/types';
import { EntityEditor } from './components/EntityEditor';
import { PathEditor } from './components/PathEditor';
import { Markdown } from './components/Markdown';
import { Search } from './features/Search';
import { Settings } from './features/Settings';
import { Tags as TagManager } from './features/Tags';
import { TaxonomyManager } from './features/TaxonomyManager';
import { copy, labels } from './locales/zh-CN';

const pageSize = 12;
const dateText = (date?: string) => date ? new Date(date).toLocaleDateString('zh-CN') : '—';
function Tags({ row }: { row: Row }) { return <div className="tag-list">{row.tags?.map((tag: Row) => <Tag key={tag.id}>{tag.name}</Tag>)}</div>; }
function Status({ value }: { value: string }) { return <span className={`status status-${value}`}><i />{labels[value]}</span>; }

export function App() {
    const [data, setData] = useState<Snapshot>();
    const [fatal, setFatal] = useState('');
    const [view, setView] = useState('projects');
    const [projectId, setProjectId] = useState<string>();
    const [previewProjectId, setPreviewProjectId] = useState<string>();
    const [selectedCompany, setSelectedCompany] = useState<string>();
    const [tab, setTab] = useState('overview');
    const [editor, setEditor] = useState<{ kind: EntityKind; row?: Row; projectId?: string }>();
    const [pathEditor, setPathEditor] = useState<{ row?: Row; projectId: string }>();
    const [detail, setDetail] = useState<{ kind: EntityKind; row: Row }>();
    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>();
    const [category, setCategory] = useState<string>();
    const [page, setPage] = useState(1);
    const [dark, setDark] = useState(false);
    const [busy, setBusy] = useState(false);
    const [manager, setManager] = useState<'company' | 'category'>();
    const managerTrigger = useRef<HTMLElement>(null);
    const batchTrigger = useRef<HTMLButtonElement>(null);
    const closeManager = () => {
        setManager(undefined);
        requestAnimationFrame(() => managerTrigger.current?.focus());
    };
    const [batch, setBatch] = useState(false);
    const [checked, setChecked] = useState<string[]>([]);
    const [moving, setMoving] = useState(false);
    const [destination, setDestination] = useState<string>();
    const [moveBusy, setMoveBusy] = useState(false);
    const [moveError, setMoveError] = useState('');
    const [moveNotice, setMoveNotice] = useState('');
    const [errorModal, errorHolder] = Modal.useModal();
    const onError = useCallback((error: unknown) => { errorModal.error({ title: copy.error, content: error instanceof Error ? error.message : String(error) }); }, [errorModal]);
    const reload = useCallback(async () => {
        const result = await window.hub.snapshot();
        setData(result);
        setSelectedCompany(current => current === UNGROUPED_COMPANY || result.companies.some(company => company.id === current)
            ? current : undefined);
        setCategory(current => result.categories.some(item => item.id === current) ? current : undefined);
        setChecked(current => current.filter(id => result.projects.some(item => item.id === id)));
        setDark(result.settings.theme === 'dark');
        setFatal('');
    }, []);
    useEffect(() => { void reload().catch(error => setFatal(String(error))); }, [reload]);
    useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
    const navigate = useCallback((next: string) => {
        setView(next); setProjectId(undefined); setPreviewProjectId(undefined); setQuery(''); setPage(1); setCategory(undefined);
        setStatusFilter(undefined); setBatch(false); setChecked([]); setMoveNotice('');
    }, []);
    useEffect(() => {
        const listener = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !editor && !pathEditor && !manager && !moving) { event.preventDefault(); navigate('search'); }
        };
        document.addEventListener('keydown', listener); return () => document.removeEventListener('keydown', listener);
    }, [navigate, editor, pathEditor, manager, moving]);
    const run = async (job: () => Promise<unknown>) => {
        setBusy(true); try { await job(); } catch (e) { onError(e); } finally { setBusy(false); }
    };
    if (!data) return <ConfigProvider locale={zhCN}><div className="startup">{fatal ? <Alert type="error" title="无法读取本地资料" description={fatal} action={<Button onClick={() => void reload().catch(e => setFatal(String(e)))}>重试</Button>} /> : <Spin description="正在打开本地工作台…"><div className="startup-space" /></Spin>}</div></ConfigProvider>;
    const project = data.projects.find(p => p.id === projectId);
    const companyName = (id: string | null) => data.companies.find(company => company.id === id)?.name ?? copy.ungrouped;
    const hasUngroupedProjects = data.projects.some(project => project.company_id == null);
    const scopedProjects = data.projects.filter(p => !selectedCompany || (p.company_id ?? UNGROUPED_COMPANY) === selectedCompany);
    const previewProject = scopedProjects.find(p => p.id === previewProjectId) ?? scopedProjects[0];
    const scopedIds = new Set(scopedProjects.map(p => p.id));
    const projectById = new Map(data.projects.map(p => [p.id, p]));
    const projectLocation = (id: string) => {
        const parent = projectById.get(id);
        return parent ? `${companyName(parent.company_id)} / ${parent.name}` : '';
    };
    const companyScopeLabel = selectedCompany ? companyName(selectedCompany) : copy.allCompanies;
    const paths = data.paths.filter(path => path.project_id === projectId);
    const openProject = (id: string) => { setProjectId(id); setView('projects'); setTab('overview'); setQuery(''); setPage(1); };
    const create = (kind: EntityKind) => {
        if (kind !== 'project' && !project && !scopedProjects.length) { errorModal.info({ title: '先创建一个项目', content: '日志、里程碑和文档都归属于项目。' }); return; }
        setEditor({ kind, projectId });
    };
    const remove = (kind: EntityKind, row: Row, mode: 'trash' | 'restore' | 'purge' = 'trash') => {
        errorModal.confirm({ title: mode === 'restore' ? '恢复这条资料？' : mode === 'purge' ? '永久删除？此操作不可撤销' : `将${labels[kind]}移入回收站？`,
            content: kind === 'project' ? '项目内资料会随项目一同隐藏。不会删除磁盘上的目录或源码。' : '只操作本地工具中的资料，不修改磁盘项目文件。',
            okText: mode === 'restore' ? '恢复' : '确认删除', cancelText: '取消', okButtonProps: { danger: mode !== 'restore' },
            onOk: async () => { await window.hub.remove({ kind, id: row.id, mode }); await reload(); setDetail(undefined); if (kind === 'project' && row.id === projectId) navigate('projects'); }
        });
    };
    const openResult = (kind: EntityKind, row: Row) => {
        const id = row.entity_id ?? row.id;
        if (kind === 'project') { openProject(id); return; }
        const list = kind === 'log' ? data.logs : kind === 'milestone' ? data.milestones : kind === 'todo' ? data.todos : data.documents;
        const item = list.find(item => item.id === id); if (item) setDetail({ kind, row: item });
    };
    const changeTheme = () => void run(async () => { await window.hub.settings({ theme: dark ? 'light' : 'dark' }); setDark(!dark); });
    const navItems = [
        ['projects', LayoutGrid, copy.projects], ['logs', Clock3, copy.logs], ['documents', BookOpen, copy.documents],
        ['search', SearchIcon, copy.search], ['tags', TagIcon, copy.tags], ['trash', Trash2, copy.trash]
    ] as const;
    const filteredProjects = scopedProjects.filter(p => (!statusFilter || p.status === statusFilter) && `${p.name} ${p.description}`.toLowerCase().includes(query.toLowerCase()));
    const visibleProjects = filteredProjects.slice((page - 1) * pageSize, page * pageSize);
    const selectedCount = visibleProjects.filter(p => checked.includes(p.id)).length;
    const moveProjects = async () => {
        if (!destination || !checked.length || moveBusy) return;
        setMoveBusy(true); setMoveError('');
        try {
            await window.hub.moveProjects({ projectIds: checked,
                companyId: destination === UNGROUPED_COMPANY ? null : destination });
            await reload();
            setMoveNotice(`已将 ${checked.length} 个项目移动到「${companyName(destination)}」。`);
            setChecked([]); setMoving(false); setPage(1);
        } catch (error) { setMoveError(error instanceof Error ? error.message : String(error)); }
        finally { setMoveBusy(false); }
    };
    const listKind: EntityKind = view === 'logs' ? 'log' : view === 'documents' ? 'document' : tab === 'logs' ? 'log' : tab === 'milestones' ? 'milestone' : 'document';
    const contentRows = (listKind === 'log' ? data.logs : listKind === 'milestone' ? data.milestones : data.documents)
        .filter(row => (project ? row.project_id === projectId : scopedIds.has(row.project_id)) && (!category || row.category_id === category)
            && `${row.title} ${row.body_md ?? row.description_md}`.toLowerCase().includes(query.toLowerCase()));
    const contentList = (rows: Row[], kind: EntityKind) => <>
        <div className={kind === 'log' ? 'record-list' : 'content-grid'}>{rows.slice((page - 1) * pageSize, page * pageSize).map(row => <article className="content-card panel" key={row.id}>
            <div className="card-meta"><span>{kind === 'log' ? row.occurred_on : kind === 'document' ? data.categories.find(c => c.id === row.category_id)?.name : dateText(row.due_date)}</span>{kind === 'milestone' && <Status value={row.status} />}{kind !== 'milestone' && <span>{kind === 'log' ? labels[row.log_type] : dateText(row.updated_at)}</span>}</div>
            <button className="title-link" onClick={() => setDetail({ kind, row })}><h3>{row.title}</h3></button>
            <p className="excerpt">{String(row.body_md ?? row.description_md ?? '').replace(/[#*`>]/g, '').slice(0, 170) || '暂无正文，点击补充内容。'}</p>
            <Tags row={row} />
            <div className="card-bottom"><span className="muted">{projectLocation(row.project_id)}</span><Button type="text" size="small" onClick={() => setDetail({ kind, row })}>查看 <ArrowUpRight size={14} /></Button></div>
            {kind === 'milestone' && <div className="muted milestone-note">关联 {data.logs.filter(log => log.milestone_id === row.id).length} 条日志{row.due_date && row.due_date < new Date().toLocaleDateString('sv-SE') && !['completed','cancelled'].includes(row.status) ? ' · 已超过计划日期' : ''}</div>}
        </article>)}</div>
        {!rows.length && <div className="panel empty-panel"><Empty description={query || category ? '没有匹配内容，试试调整筛选条件。' : `还没有${labels[kind]}，记录第一条吧。`} /><Button type="primary" onClick={() => create(kind)}>新建{labels[kind]}</Button></div>}
        <Pagination current={page} pageSize={pageSize} total={rows.length} onChange={setPage} showSizeChanger={false} hideOnSinglePage />
    </>;
    const activityEvents = [
        ...data.logs.filter(row => row.project_id === projectId).map(row => ({ kind: 'log' as const, row, date: row.occurred_on })),
        ...data.milestones.filter(row => row.project_id === projectId).map(row => ({ kind: 'milestone' as const, row, date: row.updated_at })),
        ...data.documents.filter(row => row.project_id === projectId).map(row => ({ kind: 'document' as const, row, date: row.updated_at })),
        ...data.todos.filter(row => row.project_id === projectId).map(row => ({ kind: 'todo' as const, row, date: row.updated_at }))
    ].sort((left, right) => Date.parse(right.date) - Date.parse(left.date));
    const activityTimeline = <section className="panel">
        <div className="section-heading"><h2>项目活动</h2><span className="muted">日志、里程碑和文档</span></div>
        {activityEvents.length ? <div className="record-list">{activityEvents.map(({ kind, row, date }) =>
            <button className="recent-row" key={`${kind}-${row.id}`} onClick={() => setDetail({ kind, row })}>
                {kind === 'log' ? <Clock3 size={17} /> : kind === 'milestone' ? <Target size={17} /> : kind === 'todo' ? <Check size={17} /> : <FileText size={17} />}
                <div><strong>{row.title}</strong><span>{labels[kind]} · {dateText(date)}{kind === 'log' ? ` · ${labels[row.log_type]}` : ''}{kind === 'milestone' ? ` · ${labels[row.status]}` : ''}</span></div>
                <ChevronRight size={15} />
            </button>)}
        </div> : <Empty description="还没有项目活动。添加日志、里程碑或文档后会显示在这里。" />}
    </section>;
    const todos = data.todos.filter(row => row.project_id === projectId);
    const toggleTodo = async (row: Row) => {
        await run(async () => {
            await window.hub.save({ kind: 'todo', id: row.id, expectedUpdatedAt: row.updated_at,
                data: { project_id: row.project_id, title: row.title, due_date: row.due_date, is_done: !row.is_done }, tags: [] });
            await reload();
        });
    };
    const todoList = <section className="panel">
        <div className="section-heading"><h2>项目待办</h2><Button type="primary" icon={<Plus size={15} />} onClick={() => create('todo')}>新建待办</Button></div>
        {todos.length ? <div className="record-list">{todos.map(row => <div className="todo-row" key={row.id}>
            <Checkbox checked={Boolean(row.is_done)} onChange={() => void toggleTodo(row)} aria-label={`完成待办：${row.title}`} />
            <div><strong className={row.is_done ? 'todo-done' : ''}>{row.title}</strong><span className="muted">{row.due_date ? `截止 ${dateText(row.due_date)}` : '无截止日期'}{row.is_done ? ` · 完成于 ${dateText(row.completed_at)}` : ''}</span></div>
            <Button type="text" aria-label={`编辑待办：${row.title}`} icon={<MoreHorizontal size={17} />} onClick={() => setEditor({ kind: 'todo', row: { ...row, is_done: Boolean(row.is_done) }, projectId })} />
            <Button type="text" danger aria-label={`删除待办：${row.title}`} icon={<Trash2 size={17} />} onClick={() => remove('todo', row)} />
        </div>)}</div> : <Empty description={copy.todoEmpty} />}
    </section>;
    const pathCards = <div className="path-list">{paths.map(path => <div className="path-card" key={path.id}>
        <div className="path-icon"><FolderOpen size={20} /></div><div className="path-info"><div><strong>{path.label}</strong>{path.is_primary ? <Tag>主路径</Tag> : null}{!path.exists && <Tag color="orange">目录不存在</Tag>}</div><code>{path.absolute_path}</code></div>
        <div className="path-actions"><Button title="复制路径" aria-label="复制路径" icon={<Copy size={15} />} onClick={() => void run(() => window.hub.copyPath(path.id))} /><Button onClick={() => setPathEditor({ row: { ...path, is_primary: Boolean(path.is_primary) }, projectId: projectId! })}>编辑</Button>
            <Button type="primary" ghost icon={<ArrowUpRight size={15} />} onClick={() => void run(() => window.hub.openPath(path.id))}>打开目录</Button>
            <Button type="text" danger aria-label="移除路径" icon={<Trash2 size={15} />} onClick={() => errorModal.confirm({ title: '移除登记路径？', content: '不会删除实际目录，项目必须保留至少一个路径。', onOk: async () => { await window.hub.pathDelete(path.id); await reload(); } })} /></div>
    </div>)}</div>;
    const title = project ? project.name : view === 'projects' ? copy.projects : copy[view as keyof typeof copy] ?? copy.projects;
    return <ConfigProvider locale={zhCN} theme={{ algorithm: dark ? antTheme.darkAlgorithm : antTheme.defaultAlgorithm, token: { colorPrimary: dark ? '#91A7FF' : '#3659D9', borderRadius: 8, fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif', fontSize: 14 } }}>
        {errorHolder}<div className="app-shell">
            <aside className="sidebar"><div className="brand"><div className="brand-icon"><Folder size={23} /></div><div><strong>DevTrail<span className="brand-dot">.</span></strong><span>{copy.brand}</span></div></div>
                <div className="workspace-label">WORKSPACE <span>个人空间</span></div>
                <div style={{ margin: '0 8px 12px' }}>
                    <div className="sidebar-caption">{copy.companies}</div>
                    <Select aria-label={copy.companies} virtual={false} style={{ width: '100%' }} value={selectedCompany ?? ''}
                        options={[{ value: '', label: copy.allCompanies },
                            ...((hasUngroupedProjects || selectedCompany === UNGROUPED_COMPANY) ? [{ value: UNGROUPED_COMPANY, label: copy.ungrouped }] : []),
                            ...data.companies.map(company => ({ value: company.id, label: company.name }))]}
                        onChange={value => { setSelectedCompany(value || undefined); navigate(view); }} />
                    <Button type="link" size="small" onClick={event => { managerTrigger.current = event.currentTarget; setManager('company'); }}>{copy.manageCompanies}</Button>
                </div>
                <nav>{navItems.map(([key, Icon, label]) => <button key={key} className={`nav-item ${view === key ? 'selected' : ''}`} onClick={() => navigate(key)}><Icon size={18} /><span>{label}</span>{key === 'projects' && <em>{scopedProjects.length}</em>}</button>)}</nav>
                <div className="sidebar-projects"><div className="sidebar-caption">置顶项目 <Pin size={13} /></div>{scopedProjects.filter(p => p.is_pinned).slice(0, 6).map(p => <button key={p.id} onClick={() => openProject(p.id)}><i className={`project-dot dot-${p.status}`} /><span>{p.name}</span></button>)}{!scopedProjects.some(p => p.is_pinned) && <p>常用项目可以置顶在这里</p>}</div>
                <div className="sidebar-bottom"><button className={`nav-item ${view === 'settings' ? 'selected' : ''}`} onClick={() => navigate('settings')}><Settings2 size={18} /><span>设置与备份</span></button><div className="local-badge"><span className="online-dot" />{copy.local}<ShieldCheck size={14} /></div></div>
            </aside>
            <div className="workspace"><header className="topbar"><div className="breadcrumb">工作空间 <ChevronRight size={14} /><span>{project ? `${companyName(project.company_id)} / 项目详情` : `${companyScopeLabel} / ${title}`}</span></div><div className="top-actions"><button className="global-search" onClick={() => navigate('search')}><SearchIcon size={16} /><span>搜索工作空间</span><kbd>Ctrl K</kbd></button><Button type="text" title={dark ? '切换浅色主题' : '切换深色主题'} aria-label="切换主题" icon={dark ? <Sun size={18} /> : <Moon size={18} />} onClick={changeTheme} /><div className="avatar">我</div></div></header>
                <main className="main-content"><div className="page-heading"><div>{project && <button className="back-link" onClick={() => navigate('projects')}><ArrowLeft size={14} />返回所有项目</button>}<div className="title-row"><h1>{title}</h1>{project && <Status value={project.status} />}{!project && view === 'projects' && <span className="count-badge">{scopedProjects.length}</span>}</div><p>{project ? project.description || '项目的路径、进展与技术资料，都在这里。' : view === 'projects' ? copy.subtitle : view === 'logs' ? '记录每一步进展，沉淀每一次决策。' : view === 'documents' ? '把分散的知识，整理成清晰的项目资产。' : view === 'search' ? '从标题到正文，快速找到需要的那一条。' : view === 'trash' ? '误删的资料可以恢复，真实项目文件始终安全。' : view === 'tags' ? copy.tagsHelp : copy.settingsHelp}</p></div>
                    <div className="button-row">{project ? <><Button onClick={() => setEditor({ kind: 'project', row: { ...project, is_pinned: Boolean(project.is_pinned) } })}>编辑项目</Button><Button type="text" danger aria-label="删除项目" icon={<Trash2 size={17} />} onClick={() => remove('project', project)} /></> : ['projects','logs','documents'].includes(view) && <Button type="primary" size="large" icon={<Plus size={18} />} onClick={() => create(view === 'projects' ? 'project' : view === 'logs' ? 'log' : 'document')}>新建{view === 'projects' ? '项目' : view === 'logs' ? '日志' : '文档'}</Button>}</div>
                </div>
                {data.backupWarning && <Alert className="field-alert" type="warning" title={data.backupWarning} />}
                {(view === 'documents' || (view === 'projects' && project && tab === 'documents')) &&
                    <div className="button-row"><Button onClick={event => {
                        managerTrigger.current = event.currentTarget; setManager('category');
                    }}>
                        {copy.manageCategories}
                    </Button></div>}
                {view === 'projects' && !project && <>
                    <div className="stats-grid"><div className="stat-card"><div className="stat-icon blue"><Folder size={21} /></div><div><span>管理项目</span><strong>{scopedProjects.length}<small>个项目</small></strong></div></div><div className="stat-card"><div className="stat-icon green"><Target size={21} /></div><div><span>正在推进</span><strong>{scopedProjects.filter(p => p.status === 'active').length}<small>个进行中</small></strong></div></div><div className="stat-card"><div className="stat-icon amber"><Clock3 size={21} /></div><div><span>开发记录</span><strong>{data.logs.filter(log => scopedIds.has(log.project_id)).length}<small>条记录</small></strong></div></div><div className="stat-card"><div className="stat-icon violet"><FileText size={21} /></div><div><span>知识文档</span><strong>{data.documents.filter(doc => scopedIds.has(doc.project_id)).length}<small>篇文档</small></strong></div></div></div>
                    <div className="projects-workbench">
                        <section className="projects-browser" aria-label="项目浏览">
                            <div className="list-toolbar"><div className="toolbar-tabs"><button className={!statusFilter ? 'active' : ''} onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部项目</button><button className={statusFilter === 'active' ? 'active' : ''} onClick={() => { setStatusFilter('active'); setPage(1); }}>进行中</button><button className={statusFilter === 'archived' ? 'active' : ''} onClick={() => { setStatusFilter('archived'); setPage(1); }}>已归档</button></div><Input className="local-search" prefix={<SearchIcon size={15} />} placeholder="按名称或说明筛选" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} allowClear /></div>
                            <div className="list-toolbar batch-toolbar">
                                <Button ref={batchTrigger} disabled={!scopedProjects.length && !batch} onClick={() => { setBatch(!batch); setChecked([]); setMoveNotice(''); }}>{batch ? copy.exitBatchGroup : copy.batchGroup}</Button>
                                {batch && <div className="button-row"><Checkbox disabled={!visibleProjects.length} checked={selectedCount > 0 && selectedCount === visibleProjects.length} indeterminate={selectedCount > 0 && selectedCount < visibleProjects.length} onChange={event => { const ids = visibleProjects.map(p => p.id); setChecked(current => event.target.checked ? [...new Set([...current, ...ids])].slice(0, 500) : current.filter(id => !ids.includes(id))); }}>{copy.selectPage}</Checkbox><span role="status">已选 {checked.length} 个项目{checked.length === 500 ? '（已达上限）' : ''}</span><Button disabled={!checked.length} onClick={() => setChecked([])}>{copy.clearSelection}</Button><Button type="primary" disabled={!checked.length} onClick={() => { setDestination(undefined); setMoveError(''); setMoving(true); }}>{copy.moveToGroup}</Button></div>}
                            </div>
                            <div role="status">{moveNotice && <Alert type="success" title={moveNotice} />}</div>
                            <div className="project-list">{visibleProjects.map(p => {
                                const primary = data.paths.find(path => path.project_id === p.id && path.is_primary);
                                return <article className={`project-row ${previewProject?.id === p.id ? 'is-active' : ''}`} key={p.id}>
                                    {batch && <Checkbox aria-label={`选择项目：${p.name}`} checked={checked.includes(p.id)} disabled={checked.length >= 500 && !checked.includes(p.id)} onChange={event => setChecked(current => event.target.checked ? [...current, p.id] : current.filter(id => id !== p.id))} />}
                                    <button className="project-row-main" onClick={() => setPreviewProjectId(p.id)}><span className={`project-row-mark dot-${p.status}`} /><span className="project-row-copy"><strong>{p.name}{p.is_pinned ? <Pin size={13} /> : null}</strong><small>{p.description || '暂无项目说明'}</small></span><Status value={p.status} /><ChevronRight size={16} /></button>
                                    <Button type="text" aria-label={`编辑项目：${p.name}`} icon={<MoreHorizontal size={18} />} onClick={() => setEditor({ kind: 'project', row: { ...p, is_pinned: Boolean(p.is_pinned) } })} />
                                    <span className="project-row-meta"><span><Clock3 size={13} />{data.logs.filter(l => l.project_id === p.id).length} 条记录</span><span><Folder size={13} />{primary?.label ?? '未登记路径'}</span></span>
                                </article>;
                            })}{!filteredProjects.length && <div className="project-list-empty"><Empty description={data.projects.length ? '没有符合条件的项目' : '还没有项目，从连接一个本地目录开始。'} />{!data.projects.length && <Button type="primary" icon={<Plus size={16} />} onClick={() => create('project')}>新建第一个项目</Button>}</div>}</div>
                            <Pagination current={page} pageSize={pageSize} total={filteredProjects.length} onChange={setPage} showSizeChanger={false} hideOnSinglePage />
                        </section>
                        <aside className="project-inspector" aria-label="项目速览">{previewProject ? <>
                            <div className="inspector-eyebrow">项目速览 <Status value={previewProject.status} /></div><h2>{previewProject.name}</h2><p>{previewProject.description || '这个项目还没有说明。补充目标与背景，之后更容易快速回到工作状态。'}</p>
                            <div className="inspector-stats"><div><strong>{data.logs.filter(log => log.project_id === previewProject.id).length}</strong><span>开发记录</span></div><div><strong>{data.documents.filter(doc => doc.project_id === previewProject.id).length}</strong><span>技术文档</span></div><div><strong>{data.todos.filter(todo => todo.project_id === previewProject.id && !todo.is_done).length}</strong><span>待处理</span></div></div>
                            <div className="inspector-section"><span>本地目录</span><code>{data.paths.find(path => path.project_id === previewProject.id && path.is_primary)?.absolute_path ?? '尚未登记主目录'}</code></div>
                            <div className="inspector-section"><span>最近开发记录</span>{data.logs.filter(log => log.project_id === previewProject.id).sort((a,b) => String(b.occurred_on).localeCompare(String(a.occurred_on))).slice(0,3).map(log => <button className="inspector-log" key={log.id} onClick={() => setDetail({ kind: 'log', row: log })}><strong>{log.title}</strong><small>{log.occurred_on} · {labels[log.log_type]}</small></button>)}{!data.logs.some(log => log.project_id === previewProject.id) && <small className="muted">还没有开发记录</small>}</div>
                            <div className="inspector-actions"><Button type="primary" block onClick={() => openProject(previewProject.id)}>打开项目 <ArrowUpRight size={15} /></Button><Button block icon={<Plus size={15} />} onClick={() => setEditor({ kind: 'log', projectId: previewProject.id })}>记录进展</Button></div>
                        </> : <div className="inspector-empty"><FolderOpen size={28} /><strong>选择一个项目</strong><span>项目概况、资料数量和最近记录会显示在这里。</span></div>}</aside>
                    </div>
                    {data && <div hidden>
                    <div className="list-toolbar"><div className="toolbar-tabs"><button className={!statusFilter ? 'active' : ''} onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部项目</button><button className={statusFilter === 'active' ? 'active' : ''} onClick={() => { setStatusFilter('active'); setPage(1); }}>进行中</button><button className={statusFilter === 'archived' ? 'active' : ''} onClick={() => { setStatusFilter('archived'); setPage(1); }}>已归档</button></div><Input className="local-search" prefix={<SearchIcon size={15} />} placeholder="按名称或说明筛选" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} allowClear /></div>
                    <div className="list-toolbar">
                        <Button ref={batchTrigger} disabled={!scopedProjects.length && !batch} onClick={() => {
                            setBatch(!batch); setChecked([]); setMoveNotice('');
                        }}>{batch ? copy.exitBatchGroup : copy.batchGroup}</Button>
                        {batch && <div className="button-row">
                            <Checkbox disabled={!visibleProjects.length} checked={selectedCount > 0 && selectedCount === visibleProjects.length}
                                indeterminate={selectedCount > 0 && selectedCount < visibleProjects.length}
                                onChange={event => {
                                    const ids = visibleProjects.map(p => p.id);
                                    setChecked(current => event.target.checked ? [...new Set([...current, ...ids])].slice(0, 500)
                                        : current.filter(id => !ids.includes(id)));
                                }}>{copy.selectPage}</Checkbox>
                            <span role="status">已选 {checked.length} 个项目{checked.length === 500 ? '（已达上限）' : ''}</span>
                            <Button disabled={!checked.length} onClick={() => setChecked([])}>{copy.clearSelection}</Button>
                            <Button type="primary" disabled={!checked.length} onClick={() => {
                                setDestination(undefined); setMoveError(''); setMoving(true);
                            }}>{copy.moveToGroup}</Button>
                        </div>}
                    </div>
                    <div role="status">{moveNotice && <Alert type="success" title={moveNotice} />}</div>
                    <div className="project-grid">{visibleProjects.map(p => {
                        const primary = data.paths.find(path => path.project_id === p.id && path.is_primary);
                        return <article className="project-card panel" key={p.id}><div className="project-card-top"><div className="folder-tile"><Folder size={24} /></div>{batch && <Checkbox aria-label={`选择项目：${p.name}`}
                            checked={checked.includes(p.id)} disabled={checked.length >= 500 && !checked.includes(p.id)}
                            onChange={event => setChecked(current => event.target.checked ? [...current, p.id]
                                : current.filter(id => id !== p.id))} />}<Status value={p.status} /><Button type="text" aria-label="编辑项目" icon={<MoreHorizontal size={19} />} onClick={() => setEditor({ kind: 'project', row: { ...p, is_pinned: Boolean(p.is_pinned) } })} /></div><button className="title-link" onClick={() => openProject(p.id)}><h2>{p.name}{p.is_pinned ? <Pin size={14} /> : null}</h2></button><Tag>{companyName(p.company_id)}</Tag><p className="project-description">{p.description || '还没有项目说明，点击编辑补充。'}</p><Tags row={p} /><div className="project-path"><MapPin size={14} /><code title={primary?.absolute_path}>{primary?.absolute_path ?? '未登记路径'}</code>{primary && <button title="打开主目录" aria-label="打开主目录" onClick={() => void run(() => window.hub.openPath(primary.id))}><ArrowUpRight size={15} /></button>}</div><div className="project-metrics"><span><Clock3 size={14} />{data.logs.filter(l => l.project_id === p.id).length} 条日志</span><span><FileText size={14} />{data.documents.filter(d => d.project_id === p.id).length} 篇文档</span></div><div className="card-bottom"><span className="muted">更新于 {dateText(p.updated_at)}</span><Button type="text" size="small" onClick={() => openProject(p.id)}>进入项目 <ArrowUpRight size={14} /></Button></div></article>;
                    })}<button className="new-project-card" onClick={() => create('project')}><span><Plus size={26} /></span><strong>添加一个新项目</strong><p>连接本地目录，开始记录</p></button></div>
                    {!filteredProjects.length && data.projects.length > 0 && <Empty description="没有符合条件的项目" />}
                    <Pagination current={page} pageSize={pageSize} total={filteredProjects.length} onChange={setPage} showSizeChanger={false} hideOnSinglePage />
                    </div>}
                </>}
                {view === 'projects' && project && <>
                    <Tags row={project} /><Tabs activeKey={tab} onChange={value => { setTab(value); setQuery(''); setCategory(undefined); setPage(1); }} items={[{ key: 'overview', label: '项目概览' }, { key: 'activity', label: '活动' }, { key: 'todos', label: `待办 ${data.todos.filter(t => t.project_id === projectId && !t.is_done).length}` }, { key: 'logs', label: `开发日志 ${data.logs.filter(l => l.project_id === projectId).length}` }, { key: 'milestones', label: '里程碑' }, { key: 'documents', label: '技术文档' }]} />
                    {tab === 'activity' ? activityTimeline : tab === 'todos' ? todoList : tab === 'overview' ? <><section className="panel"><div className="section-heading"><h2><FolderOpen size={20} />项目路径</h2><Button icon={<Plus size={15} />} onClick={() => setPathEditor({ projectId: projectId! })}>添加路径</Button></div>{pathCards}</section><div className="overview-grid"><section className="panel"><div className="section-heading"><h2>最近开发记录</h2><Button type="link" onClick={() => { setTab('logs'); setPage(1); }}>查看全部</Button></div>{data.logs.filter(l => l.project_id === projectId).slice(0, 4).map(log => <button className="recent-row" key={log.id} onClick={() => setDetail({ kind: 'log', row: log })}><Clock3 size={17} /><div><strong>{log.title}</strong><span>{log.occurred_on} · {labels[log.log_type]}</span></div><ChevronRight size={15} /></button>)}{!data.logs.some(l => l.project_id === projectId) && <p className="muted">还没有记录。写下今天完成的第一件事吧。</p>}<Button className="field-alert" icon={<Plus size={15} />} onClick={() => create('log')}>写开发日志</Button></section><section className="panel"><div className="section-heading"><h2>项目资料</h2><BookOpen size={20} /></div><div className="quick-metrics"><div><strong>{data.documents.filter(d => d.project_id === projectId).length}</strong><span>技术文档</span></div><div><strong>{data.milestones.filter(m => m.project_id === projectId && m.status === 'completed').length} / {data.milestones.filter(m => m.project_id === projectId).length}</strong><span>已完成里程碑</span></div></div><div className="button-row"><Button onClick={() => create('document')}>编写文档</Button><Button onClick={() => { setView('search'); setPage(1); }}>搜索项目资料</Button></div></section></div></> : <><div className="list-toolbar"><h2>{labels[listKind]}</h2><div className="button-row"><Input prefix={<SearchIcon size={15} />} placeholder="筛选标题或正文" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} allowClear />{listKind === 'document' && <Select className="category-select" allowClear placeholder="所有分类" value={category} onChange={value => { setCategory(value); setPage(1); }} options={data.categories.map(c => ({ value: c.id, label: c.name }))} />}<Button type="primary" icon={<Plus size={16} />} onClick={() => create(listKind)}>新建{labels[listKind]}</Button></div></div>{contentList(contentRows, listKind)}</>}
                </>}
                {(view === 'logs' || view === 'documents') && <><div className="list-toolbar"><span className="muted">共 {contentRows.length} 条资料</span><div className="button-row">{view === 'documents' && <Select className="category-select" allowClear placeholder="所有分类" value={category} onChange={value => { setCategory(value); setPage(1); }} options={data.categories.map(c => ({ value: c.id, label: c.name }))} />}<Input prefix={<SearchIcon size={15} />} placeholder="筛选标题或正文" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} allowClear /></div></div>{contentList(contentRows, view === 'logs' ? 'log' : 'document')}</>}
                {view === 'search' && <Search key={JSON.stringify([selectedCompany, projectId])} data={data}
                    projects={scopedProjects} companyId={selectedCompany}
                    initialProject={projectId} onOpen={openResult} onError={onError} />}
                {view === 'settings' && <Settings data={data} reload={reload} run={run} />}
                {view === 'tags' && <TagManager data={data} reload={reload} run={run} />}
                {view === 'trash' && <section className="panel">{data.trash.length ? data.trash.slice((page - 1) * pageSize, page * pageSize).map(row => <div className="trash-row" key={`${row.kind}-${row.id}`}><div className="trash-icon"><Trash2 size={19} /></div><div><h3>{row.name ?? row.title}</h3><span className="muted">{labels[row.kind]} · 删除于 {dateText(row.deleted_at)}</span></div><div className="button-row"><Button onClick={() => remove(row.kind, row, 'restore')}>恢复</Button><Button danger type="text" onClick={() => remove(row.kind, row, 'purge')}>永久删除</Button></div></div>) : <Empty description="回收站为空" />}<Pagination current={page} pageSize={pageSize} total={data.trash.length} onChange={setPage} hideOnSinglePage showSizeChanger={false} /></section>}
                <footer className="page-footer"><span>DEVTRAIL</span><span><Check size={13} />{busy ? '正在处理…' : '本机工作空间'}</span></footer>
                </main>
                <aside className="workspace-privacy" aria-label={copy.privacyTitle}>
                    <div className="workspace-privacy-row">
                        <ShieldCheck size={15} aria-hidden="true" />
                        <strong>{copy.privacyTitle}</strong>
                        <span>{copy.privacySummary}</span>
                        <Button type="link" size="small" onClick={() => navigate('settings')}>{copy.manageBackup}</Button>
                    </div>
                </aside>
            </div>
        </div>
        {editor && <EntityEditor key={`${editor.kind}-${editor.row?.id ?? 'new'}`} {...editor} snapshot={data}
            defaultCompanyId={selectedCompany === UNGROUPED_COMPANY ? undefined : selectedCompany}
            availableProjects={scopedProjects} onClose={() => setEditor(undefined)} onSaved={reload} onError={onError} />}
        {manager && <TaxonomyManager type={manager} data={data} reload={reload} onClose={closeManager} />}
        <Modal open={moving} title={copy.moveToGroup} onCancel={() => setMoving(false)}
            afterClose={() => { if (checked.length === 0) batchTrigger.current?.focus(); }}
            mask={{ closable: false }} keyboard={!moveBusy} closable={!moveBusy} confirmLoading={moveBusy}
            cancelButtonProps={{ disabled: moveBusy }} okButtonProps={{ disabled: !destination }}
            okText="确认移动" onOk={() => void moveProjects()}>
            <p>将 {checked.length} 个项目移到{destination ? `「${companyName(destination)}」` : '所选分组'}。</p>
            <p className="muted">{copy.batchHelp}</p>
            <Select virtual={false} aria-label={copy.targetCompany} placeholder={copy.targetCompany}
                style={{ width: '100%' }} value={destination} onChange={setDestination} disabled={moveBusy}
                options={[...((hasUngroupedProjects || destination === UNGROUPED_COMPANY) ? [{ value: UNGROUPED_COMPANY, label: copy.ungrouped }] : []),
                    ...data.companies.map(company => ({ value: company.id, label: company.name }))]} />
            {moveError && <Alert className="field-alert" type="error" title={moveError} />}
        </Modal>
        {pathEditor && <PathEditor {...pathEditor} onClose={() => setPathEditor(undefined)} onSaved={reload} onError={onError} />}
        <Modal open={Boolean(detail)} title={detail ? labels[detail.kind] : ''} footer={null} width={900} onCancel={() => setDetail(undefined)}>
            {detail && <div className="detail-view"><div className="detail-heading"><Tag>{data.projects.find(p => p.id === detail.row.project_id)?.name}</Tag>{detail.row.status && <Status value={detail.row.status} />}<span className="muted">更新于 {dateText(detail.row.updated_at)}</span></div><h1>{detail.row.title}</h1><Tags row={detail.row} />
                {detail.kind === 'log' && <p className="muted">{detail.row.occurred_on} · {labels[detail.row.log_type]}{detail.row.milestone_id ? ` · 里程碑：${data.milestones.find(m => m.id === detail.row.milestone_id)?.title ?? '已删除里程碑'}` : ''}</p>}
                {detail.kind === 'milestone' && <p className="muted">计划日期：{detail.row.due_date ?? '未设置'}{detail.row.completed_at ? ` · 完成于 ${dateText(detail.row.completed_at)}` : ''}</p>}
                {detail.kind === 'todo' && <p className="muted">截止日期：{detail.row.due_date ? dateText(detail.row.due_date) : '未设置'}{detail.row.completed_at ? ` · 完成于 ${dateText(detail.row.completed_at)}` : ''}</p>}
                <Markdown body={detail.row.body_md ?? detail.row.description_md} />
                {detail.kind === 'milestone' && <section><h3>关联日志</h3>{data.logs.filter(l => l.milestone_id === detail.row.id).map(log => <button className="recent-row" key={log.id} onClick={() => setDetail({ kind: 'log', row: log })}>{log.title}<ChevronRight size={15} /></button>)}</section>}
                <div className="detail-actions"><Button type="primary" onClick={() => { setEditor({ kind: detail.kind, row: detail.row, projectId: detail.row.project_id }); setDetail(undefined); }}>编辑{labels[detail.kind]}</Button><Button danger type="text" onClick={() => remove(detail.kind, detail.row)}>移入回收站</Button><Button type="text" onClick={() => { openProject(detail.row.project_id); setDetail(undefined); }}>进入所属项目</Button></div>
            </div>}
        </Modal>
    </ConfigProvider>;
}
