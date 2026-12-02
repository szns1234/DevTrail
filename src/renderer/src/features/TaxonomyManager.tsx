import { useRef, useState } from 'react';
import { Alert, Button, Input, Modal, Select, Tag } from 'antd';
import type { Snapshot } from '../../../shared/types';
import { copy } from '../locales/zh-CN';

type Entry = { id: string; name: string; count: number };
type Action = { kind: 'save' | 'delete'; entry?: Entry };

export function TaxonomyManager({ type, data, onClose, reload }: {
    type: 'company' | 'category'; data: Snapshot; onClose: () => void; reload: () => Promise<void>;
}) {
    const [action, setAction] = useState<Action>();
    const [name, setName] = useState('');
    const [target, setTarget] = useState<string>();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const addButton = useRef<HTMLButtonElement>(null);
    const company = type === 'company';
    const entries: Entry[] = company ? data.companies.map(entry => ({ ...entry,
        count: data.projects.filter(project => project.company_id === entry.id).length
            + data.trash.filter(project => project.kind === 'project' && project.company_id === entry.id).length
    })) : data.categories.map(entry => ({ id: entry.id, name: entry.name, count: entry.document_count ?? 0 }));
    const migration = !company && action?.kind === 'delete' && Boolean(action.entry?.count);
    const targets = entries.filter(entry => entry.id !== action?.entry?.id);
    const title = company ? copy.manageCompanies : copy.manageCategories;
    const addLabel = company ? copy.addCompany : copy.addCategory;
    const fieldLabel = company ? copy.companyName : copy.categoryName;
    const start = (kind: Action['kind'], entry?: Entry) => {
        setAction({ kind, entry }); setName(entry?.name ?? ''); setTarget(undefined); setError('');
    };
    const back = () => {
        setAction(undefined);
        setError('');
        requestAnimationFrame(() => addButton.current?.focus());
    };
    const submit = async () => {
        if (!action || busy) return;
        setBusy(true); setError('');
        try {
            await window.hub.taxonomy({ type, action: action.kind, id: action.entry?.id,
                ...(action.kind === 'save' ? { name: name.trim() } : { targetId: target }) });
            await reload();
            back();
        } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
        finally { setBusy(false); }
    };
    const actionTitle = action?.kind === 'delete' ? company ? copy.deleteCompany : copy.deleteCategory
        : action?.entry ? company ? copy.renameCompany : copy.renameCategory : addLabel;
    return <Modal open title={title} width={620} onCancel={busy ? undefined : onClose} keyboard={!busy}
        closable={!busy} mask={{ closable: false }} footer={action ? <>
            <Button onClick={back} disabled={busy}>{copy.cancel}</Button>
            <Button type="primary" danger={action.kind === 'delete'} loading={busy}
                disabled={action.kind === 'save' ? !name.trim() : migration && !target}
                onClick={() => void submit()}>
                {action.kind === 'save' ? copy.save : migration ? copy.migrateCategory : '确认删除'}
            </Button>
        </> : <Button onClick={onClose}>关闭</Button>}>
        {action ? <section aria-label={actionTitle}>
            <h3>{actionTitle}{action.entry ? `：${action.entry.name}` : ''}</h3>
            {action.kind === 'save' ? <label>{fieldLabel}
                <Input autoFocus maxLength={company ? 100 : 200} value={name} status={error ? 'error' : undefined}
                    aria-describedby={error ? 'taxonomy-error' : undefined}
                    onChange={event => setName(event.target.value)} onPressEnter={() => { if (name.trim()) void submit(); }} />
            </label> : <>
                <p>{company ? copy.companyDeleteHelp : migration
                    ? `${action.entry?.count} 篇文档将迁移。${copy.migrationRequired}` : copy.emptyCategoryDelete}</p>
                {migration && (targets.length ? <Select autoFocus virtual={false} aria-label={copy.migrationTarget}
                    style={{ width: '100%' }} placeholder={copy.migrationTarget} value={target} onChange={setTarget}
                    options={targets.map(entry => ({ value: entry.id, label: entry.name }))} /> : <p>{copy.migrationUnavailable}</p>)}
            </>}
            {error && <div id="taxonomy-error" className="field-alert"><Alert type="error" title={error} /></div>}
        </section> : <>
            <div className="section-heading"><p className="muted">{company ? copy.companyHelp : copy.categoryHelp}</p>
                <Button ref={addButton} type="primary" onClick={() => start('save')}>{addLabel}</Button></div>
            {!entries.length && <p className="muted">{company ? copy.companyEmpty : copy.categoryEmpty}</p>}
            <div className="taxonomy-items">{entries.map(entry => <div className="taxonomy-row" key={entry.id}>
                <div><strong>{entry.name}</strong><div><Tag>{entry.count} {company ? '个项目' : '篇文档'}</Tag></div></div>
                <div className="button-row">
                    <Button type="text" aria-label={`${copy.rename}：${entry.name}`} onClick={() => start('save', entry)}>
                        {copy.rename}</Button>
                    <Button type="text" danger aria-label={`${copy.delete}：${entry.name}`} onClick={() => start('delete', entry)}>
                        {copy.delete}</Button>
                </div>
            </div>)}</div>
        </>}
    </Modal>;
}
