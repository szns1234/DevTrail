import { BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron';
import { dirname } from 'node:path';
import { ZodError } from 'zod';
import { idSchema } from '../../shared/schemas';
import { BackupService } from '../services/BackupService';
import { directoryExists, HubService } from '../services/HubService';

export function registerIpc(window: BrowserWindow, hub: HubService, backup: BackupService, trusted: (url: string) => boolean): void {
    const handlers: Record<string, (input: any) => any> = {
        snapshot: () => hub.snapshot(backup.warning),
        save: input => hub.save(input),
        accountList: input => hub.accountList(input),
        accountSave: input => hub.accountSave(input),
        accountDelete: input => hub.accountDelete(input),
        pathSave: input => hub.pathSave(input),
        pathDelete: input => hub.pathDelete(idSchema.parse(input)),
        chooseDirectory: async () => {
            const result = await dialog.showOpenDialog(window, { properties: ['openDirectory'] });
            return result.canceled ? null : result.filePaths[0];
        },
        openPath: async input => {
            const path = hub.pathById(idSchema.parse(input));
            if (!directoryExists(path.absolute_path)) throw new Error('目录不存在，请重新定位路径。');
            const error = await shell.openPath(path.absolute_path);
            if (error) throw new Error('无法打开目录：' + error);
            hub.repo.run('UPDATE projects SET last_opened_at=? WHERE id=?', new Date().toISOString(), path.project_id);
        },
        copyPath: input => clipboard.writeText(hub.pathById(idSchema.parse(input)).absolute_path),
        pathCheck: input => typeof input === 'string' && input.length <= 4096 && directoryExists(input),
        remove: input => hub.remove(input),
        taxonomy: input => hub.taxonomy(input),
        moveProjects: input => hub.moveProjects(input),
        search: input => hub.search.search(input),
        settings: input => hub.settings(input),
        rebuildSearch: () => hub.repo.db.transaction(() => hub.search.rebuild())(),
        openDataDirectory: async () => {
            const error = await shell.openPath(dirname(hub.databasePath));
            if (error) throw new Error(error);
        },
        backup: async () => {
            const result = await dialog.showSaveDialog(window, {
                defaultPath: `dev-trail-${new Date().toISOString().slice(0, 10)}.sqlite3`,
                filters: [{ name: 'SQLite 备份', extensions: ['sqlite3'] }]
            });
            if (result.canceled || !result.filePath) return null;
            if (result.filePath.toLowerCase() === hub.databasePath.toLowerCase()) throw new Error('不能覆盖正在使用的数据库。');
            await backup.backup(result.filePath); return result.filePath;
        },
        restore: async () => {
            const result = await dialog.showOpenDialog(window, { filters: [{ name: 'SQLite 备份', extensions: ['sqlite3'] }], properties: ['openFile'] });
            if (result.canceled) return false;
            return backup.restore(result.filePaths[0], async summary => {
                const answer = await dialog.showMessageBox(window, {
                    type: 'warning', title: '替换全部资料',
                    message: `备份包含 ${summary.projects} 个项目、${summary.paths} 条路径记录、${summary.logs} 条日志、${summary.milestones} 个里程碑、${summary.documents} 篇文档、${summary.todos} 条待办、${summary.accounts} 条帐号记录。`,
                    detail: '恢复会替换全部本地资料，并保留路径登记；不会复制路径目录里的源码或其他实际文件，也不会修改任何项目源码目录。',
                    buttons: ['取消', '确认替换'], defaultId: 0, cancelId: 0
                });
                return answer.response === 1;
            });
        }
    };
    for (const [name, handle] of Object.entries(handlers)) {
        ipcMain.handle('hub:' + name, async (event, input) => {
            if (event.sender !== window.webContents || !event.senderFrame || !trusted(event.senderFrame.url)) return { ok: false, error: '拒绝不受信任的调用。' };
            try {
                if (backup.busy) throw new Error('数据库恢复中，请稍后重试。');
                return { ok: true, value: await handle(input) };
            } catch (error) {
                if (error instanceof ZodError) {
                    console.error(`[hub:${name}] ZodError issues:`, JSON.stringify(error.issues, null, 2));
                }
                const message = error instanceof ZodError ? `输入格式不正确：${error.issues.map(i => `${i.path.join('.') || 'root'}: ${i.message}`).join('; ')}`
                    : error instanceof Error && error.message.includes('UNIQUE constraint') ? '名称或路径已存在。'
                    : error instanceof Error ? error.message : '操作失败，请重试。';
                console.error(`[hub:${name}]`, message);
                return { ok: false, error: message };
            }
        });
    }
}
