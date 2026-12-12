import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Form, Input, Modal, Spin } from 'antd';
import { Eye, EyeOff, Plus } from 'lucide-react';
import type { ProjectAccount } from '../../../shared/types';
import { copy } from '../locales/zh-CN';

interface Props {
    projectId: string;
    onError: (error: unknown) => void;
}

export function ProjectAccounts({ projectId, onError }: Props) {
    const [accounts, setAccounts] = useState<ProjectAccount[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [editor, setEditor] = useState<{ account?: ProjectAccount }>();
    const [visible, setVisible] = useState<string[]>([]);
    const [modal, contextHolder] = Modal.useModal();
    const load = useCallback(async () => {
        setLoading(true); setLoadError(false);
        try { setAccounts(await window.hub.accountList(projectId)); setVisible([]); }
        catch { setLoadError(true); }
        finally { setLoading(false); }
    }, [projectId]);
    useEffect(() => { void load(); }, [load]);
    const remove = (account: ProjectAccount) => modal.confirm({
        title: copy.accountDeleteTitle, content: copy.accountDeleteHelp,
        okText: copy.accountDelete, cancelText: copy.cancel, okButtonProps: { danger: true },
        onOk: async () => {
            try {
                await window.hub.accountDelete({ id: account.id, project_id: projectId,
                    expectedUpdatedAt: account.updated_at });
                await load();
            } catch (error) { onError(error); throw error; }
        }
    });
    return <section className="accounts-section" aria-label={copy.accountsTitle}>
        {contextHolder}
        <div className="section-heading accounts-heading"><h2>{copy.accountsTitle}</h2>
            <Button type="primary" icon={<Plus size={16} />} onClick={() => setEditor({})}>{copy.accountAdd}</Button>
        </div>
        <p className="muted accounts-storage">{copy.accountStorage}</p>
        {loadError ? <Alert type="error" title={copy.accountLoadError}
            action={<Button onClick={() => void load()}>{copy.retry}</Button>} />
            : loading ? <div className="accounts-loading" role="status"><Spin />{copy.accountLoading}</div>
                : accounts.length ? <div className="account-list">{accounts.map(account => {
                    const revealed = visible.includes(account.id);
                    return <article className="account-card" key={account.id}>
                        <header><h3>{account.account_name}</h3><div className="button-row">
                            <Button size="small" onClick={() => setEditor({ account })}>{copy.edit}</Button>
                            <Button size="small" danger type="text" onClick={() => remove(account)}>{copy.delete}</Button>
                        </div></header>
                        <div className="account-password"><span>{copy.accountPassword}</span>
                            <code>{revealed ? account.password : '••••••••'}</code>
                            <Button type="text" aria-label={revealed ? copy.accountHide : copy.accountShow}
                                aria-pressed={revealed} icon={revealed ? <EyeOff size={16} /> : <Eye size={16} />}
                                onClick={() => setVisible(current => revealed
                                    ? current.filter(id => id !== account.id) : [...current, account.id])} />
                        </div>
                        <div className="account-notes"><span>{copy.accountNotes}</span>
                            <p>{account.notes || copy.accountNoNotes}</p></div>
                    </article>;
                })}</div> : <div className="panel empty-panel"><Empty description={copy.accountEmpty} /></div>}
        {editor && <AccountEditor key={editor.account?.id ?? 'new'} projectId={projectId} account={editor.account}
            onClose={() => setEditor(undefined)} onSaved={load} onError={onError} />}
    </section>;
}

function AccountEditor({ projectId, account, onClose, onSaved, onError }: Props & {
    account?: ProjectAccount; onClose: () => void; onSaved: () => Promise<void>;
}) {
    const [form] = Form.useForm();
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false);
    const [modal, contextHolder] = Modal.useModal();
    useEffect(() => {
        window.hub.setDirty(dirty);
        return () => window.hub.setDirty(false);
    }, [dirty]);
    const close = () => {
        if (savingRef.current) return;
        if (!dirty) { onClose(); return; }
        modal.confirm({ title: copy.accountDiscardTitle, okText: copy.accountContinue,
            cancelText: copy.accountDiscard, onCancel: onClose });
    };
    const save = async () => {
        if (savingRef.current) return;
        try {
            const values = await form.validateFields();
            savingRef.current = true; setSaving(true);
            await window.hub.accountSave({ ...values, id: account?.id, project_id: projectId,
                expectedUpdatedAt: account?.updated_at });
            setDirty(false); await onSaved(); onClose();
        } catch (error) {
            if (!(error && typeof error === 'object' && 'errorFields' in error)) onError(error);
        } finally { savingRef.current = false; setSaving(false); }
    };
    return <Modal open width={480} title={account ? copy.accountEdit : copy.accountAdd}
        onCancel={close} mask={{ closable: false }} closable={!saving} keyboard={!saving}
        footer={<><Button onClick={close} disabled={saving}>{copy.cancel}</Button>
            <Button type="primary" loading={saving} onClick={() => void save()}>{copy.save}</Button></>}>
        {contextHolder}
        <Form form={form} layout="vertical" initialValues={account ?? { notes: '' }}
            onValuesChange={() => setDirty(true)} onFinish={() => void save()}>
            <Form.Item name="account_name" label={copy.accountName}
                rules={[{ required: true, whitespace: true, message: copy.accountNameRequired }, { max: 200 }]}>
                <Input autoFocus maxLength={200} autoComplete="off" placeholder={copy.accountNamePlaceholder} />
            </Form.Item>
            <Form.Item name="password" label={copy.accountPassword}
                rules={[{ required: true, message: copy.accountPasswordRequired }, { max: 4096 }]}>
                <Input.Password maxLength={4096} autoComplete="new-password" placeholder={copy.accountPasswordPlaceholder} />
            </Form.Item>
            <Form.Item name="notes" label={copy.accountNotes} rules={[{ max: 10000 }]}>
                <Input.TextArea rows={3} maxLength={10000} placeholder={copy.accountNotesPlaceholder} />
            </Form.Item>
        </Form>
    </Modal>;
}
