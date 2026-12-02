import { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, Modal, Switch } from 'antd';
import type { Row } from '../../../shared/types';
export function PathEditor({ row, projectId, onClose, onSaved, onError }: { row?: Row; projectId: string; onClose: () => void; onSaved: () => Promise<void>; onError: (error: unknown) => void }) {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const [exists, setExists] = useState<boolean | null>(null);
    const [dirty, setDirty] = useState(false);
    useEffect(() => { window.hub.setDirty(dirty); return () => window.hub.setDirty(false); }, [dirty]);
    const close = () => {
        if (!dirty) onClose();
        else Modal.confirm({ title: '放弃路径修改？', okText: '继续编辑', cancelText: '放弃修改', onCancel: onClose });
    };
    return <Modal open title={row ? '编辑项目路径' : '添加项目路径'} onCancel={close} confirmLoading={saving} onOk={async () => {
        try {
            const values = await form.validateFields(); setSaving(true);
            const found = await window.hub.pathCheck(values.absolute_path);
            if (!found && exists !== false) { setExists(false); setSaving(false); return; }
            await window.hub.pathSave({ ...values, project_id: projectId, id: row?.id, expectedUpdatedAt: row?.updated_at });
            await onSaved(); onClose();
        } catch (e) { if (!(e && typeof e === 'object' && 'errorFields' in e)) onError(e); } finally { setSaving(false); }
    }} okText={exists === false ? '仍然登记' : '保存'} cancelText="取消">
        <Form layout="vertical" form={form} onValuesChange={() => setDirty(true)} initialValues={row ?? { label: '项目目录', is_primary: false }}>
            <Form.Item name="label" label="路径名称" rules={[{ required: true, whitespace: true }]}><Input maxLength={200} /></Form.Item>
            <Form.Item label="绝对目录路径" required><div className="input-action"><Form.Item noStyle name="absolute_path" rules={[{ required: true, whitespace: true }]}><Input onChange={() => setExists(null)} /></Form.Item><Button onClick={async () => { try { const path = await window.hub.chooseDirectory(); if (path) { form.setFieldValue('absolute_path', path); setExists(true); setDirty(true); } } catch (e) { onError(e); } }}>选择</Button></div></Form.Item>
            <Form.Item name="is_primary" valuePropName="checked" label="设为主路径"><Switch /></Form.Item>
        </Form>
        {exists === false && <Alert type="warning" title="该目录不存在。可仍然登记，以后重新定位。" />}
    </Modal>;
}
