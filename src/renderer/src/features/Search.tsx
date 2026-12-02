import { useEffect, useRef, useState } from 'react';
import { Button, Empty, Input, Pagination, Select, Spin, Tag } from 'antd';
import { ArrowUpRight, Search as SearchIcon } from 'lucide-react';
import type { EntityKind, Row, Snapshot } from '../../../shared/types';
import { copy, labels } from '../locales/zh-CN';

function Highlight({ text, query }: { text: string; query: string }) {
    const index = text.toLowerCase().indexOf(query.toLowerCase().normalize('NFKC'));
    if (!query || index < 0) return <>{text}</>;
    return <>{text.slice(0, index)}<mark>{text.slice(index, index + query.length)}</mark>{text.slice(index + query.length)}</>;
}
export function Search({ data, projects, companyId, initialProject, onOpen, onError }: {
    data: Snapshot; projects: Row[]; companyId?: string; initialProject?: string;
    onOpen: (kind: EntityKind, row: Row) => void; onError: (error: unknown) => void;
}) {
    const [query, setQuery] = useState('');
    const [kind, setKind] = useState<EntityKind>();
    const [project, setProject] = useState(initialProject);
    const [category, setCategory] = useState<string>();
    const [tags, setTags] = useState<string[]>([]);
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<{ items: Row[]; total: number }>({ items: [], total: 0 });
    const [loading, setLoading] = useState(false);
    const sequence = useRef(0);
    const errorRef = useRef(onError); errorRef.current = onError;
    useEffect(() => {
        const current = ++sequence.current;
        setLoading(true);
        const timeout = setTimeout(() => {
            void window.hub.search({ query, kind, projectId: project, companyId, categoryId: category, tagIds: tags, page })
                .then(value => { if (current === sequence.current) setResult(value); })
                .catch(error => { if (current === sequence.current) errorRef.current(error); })
                .finally(() => { if (current === sequence.current) setLoading(false); });
        }, 220);
        return () => { clearTimeout(timeout); sequence.current++; };
    }, [query, kind, project, companyId, category, tags, page, data]);
    const update = (setter: (value: any) => void, value: any) => { setter(value); setPage(1); };
    return <>
        <section className="search-hero panel"><div className="search-large"><SearchIcon size={24} /><Input autoFocus variant="borderless" value={query} onChange={event => update(setQuery, event.target.value)} placeholder="搜索项目、路径、日志或文档正文…" allowClear /></div>
            <div className="filter-grid"><Select allowClear placeholder="所有类型" value={kind} onChange={value => update(setKind, value)} options={['project','log','milestone','document'].map(value => ({ value, label: labels[value] }))} />
                <Select allowClear placeholder="所有项目" value={project} onChange={value => update(setProject, value)} options={projects.map(p => ({ value: p.id, label: p.name }))} />
                <Select allowClear placeholder="文档分类" value={category} onChange={value => update(setCategory, value)} options={data.categories.map(c => ({ value: c.id, label: c.name }))} />
                <Select mode="multiple" placeholder="同时包含这些标签" value={tags} onChange={value => update(setTags, value)} options={data.tags.map(t => ({ value: t.id, label: t.name }))} /></div>
        </section>
        <div className="section-heading"><span className="muted">找到 {result.total} 条资料 · 支持中文正文与路径检索</span>{initialProject && <Button type="text" onClick={() => update(setProject, undefined)}>搜索所有项目</Button>}</div>
        <Spin spinning={loading}><div className="search-results">{result.items.map(item => <button className="result-card panel" key={`${item.entity_kind}-${item.entity_id}`} onClick={() => onOpen(item.entity_kind, item)}>
            <div className="result-meta"><Tag>{labels[item.entity_kind]}</Tag><span>{item.company_name ?? copy.ungrouped} / {item.project_name}</span><ArrowUpRight size={17} /></div>
            <h3><Highlight text={item.title} query={query} /></h3><p><Highlight text={item.content} query={query} /></p>
        </button>)}{!loading && !result.items.length && <Empty description="没有找到匹配资料，试试其他关键词或减少筛选条件。" />}</div></Spin>
        <Pagination current={page} pageSize={20} total={result.total} onChange={setPage} showSizeChanger={false} hideOnSinglePage />
    </>;
}
