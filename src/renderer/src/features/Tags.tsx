import { useState } from 'react';
import { Button, Input, Modal, Tag } from 'antd';
import type { Snapshot } from '../../../shared/types';
import { copy } from '../locales/zh-CN';

export function Tags({ data, reload, run }: {
    data: Snapshot; reload: () => Promise<void>; run: (job: () => Promise<unknown>) => Promise<void>;
}) {
    const [editing, setEditing] = useState<{ id?: string } | null>(null);
    const [name, setName] = useState('');
    const [confirm, confirmHolder] = Modal.useModal();
    const start = (tag?: Snapshot['tags'][number]) => { setEditing(tag ?? {}); setName(tag?.name ?? ''); };
    const remove = (id: string) => confirm.confirm({
        title: copy.deleteTag, content: copy.tagDeleteHelp, okText: copy.confirmDelete, okButtonProps: { danger: true },
        onOk: () => run(async () => {
            await window.hub.taxonomy({ type: 'tag', action: 'delete', id });
            await reload();
        })
    });
    return <>
        {confirmHolder}
        <section className="panel" aria-label={copy.tags}>
            <div className="section-heading"><h2>{copy.tagsList}</h2>
                <Button type="primary" onClick={() => start()}>{copy.addTag}</Button>
            </div>
            {data.tags.length ? data.tags.map(tag => <div className="taxonomy-row" key={tag.id}>
                <Tag color={tag.color}>{tag.name}</Tag>
                <div className="button-row">
                    <Button size="small" type="text" aria-label={`${copy.rename}：${tag.name}`} onClick={() => start(tag)}>{copy.rename}</Button>
                    <Button size="small" type="text" danger aria-label={`${copy.delete}：${tag.name}`} onClick={() => remove(tag.id)}>{copy.delete}</Button>
                </div>
            </div>) : <p className="muted">{copy.tagsEmpty}</p>}
        </section>
        <Modal title={editing?.id ? copy.renameTag : copy.addTag} open={Boolean(editing)} onCancel={() => setEditing(null)}
            okText={copy.save} okButtonProps={{ disabled: !name.trim() }} onOk={() => void run(async () => {
                await window.hub.taxonomy({ type: 'tag', action: 'save', id: editing?.id, name });
                await reload(); setEditing(null);
            })}>
            <Input maxLength={40} aria-label={copy.tagName} value={name} onChange={e => setName(e.target.value)} />
        </Modal>
    </>;
}
