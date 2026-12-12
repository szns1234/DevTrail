import { Alert, Button, Modal, Tag } from 'antd';
import { Database, Download, ShieldCheck } from 'lucide-react';
import type { Snapshot } from '../../../shared/types';
import { copy } from '../locales/zh-CN';

export function Settings({ data, reload, run }: {
    data: Snapshot; reload: () => Promise<void>; run: (job: () => Promise<unknown>) => Promise<void>;
}) {
    return <div className="settings-grid">
        <section className="panel"><div className="section-title"><Database size={20} /><h2>本地数据</h2><Tag color="green">SQLite</Tag></div>
            <p className="muted">项目资料保存在本机，不上传服务器。</p><label>数据库位置</label><p className="path-text">{data.databasePath}</p>
            <div className="button-row"><Button onClick={() => void run(() => window.hub.openDataDirectory())}>打开数据目录</Button><Button onClick={() => void run(() => window.hub.rebuildSearch())}>重建搜索索引</Button></div>
        </section>
        <section className="panel"><div className="section-title"><Download size={20} /><h2>备份与恢复</h2></div>
            <p className="muted">每日首次启动自动保存快照，保留最近 7 份。手动备份可保存到其他磁盘。</p>
            <div className="button-row"><Button type="primary" onClick={() => void run(async () => { const path = await window.hub.backup(); if (path) Modal.success({ title: '备份成功', content: path }); })}>导出数据库备份</Button>
                <Button onClick={() => void run(async () => { if (await window.hub.restore()) await reload(); })}>从备份恢复</Button></div>
            <Alert className="field-alert" type="warning" title="恢复会替换全部资料，不会合并，也不会修改项目源码。" />
        </section>
        <section className="panel"><div className="section-title"><ShieldCheck size={20} /><h2>隐私与使用边界</h2></div>
            <p className="muted">{copy.accountStorage} 同盘备份不能防止硬盘损坏；请定期导出到外部位置。</p><p className="muted">应用只引用项目目录，不扫描代码，不删除实际文件。远程图片和外部链接默认不加载。</p>
        </section>
    </div>;
}
