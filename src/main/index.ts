import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BackupService, createHub } from './services/BackupService';
import { registerIpc } from './ipc/register';
import { backupBeforeMigration } from './database/connection';

app.setName('DevTrail');
// Use the existing data directories so upgrades find the same database after the rename.
const userData = process.env.PROJECT_HUB_DATA
    || join(app.getPath('appData'), app.isPackaged ? 'Project Hub' : 'project-hub-development');
mkdirSync(userData, { recursive: true });
app.setPath('userData', userData);
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
    const databasePath = join(app.getPath('userData'), 'data', 'project-hub.sqlite3');
    await backupBeforeMigration(databasePath);
    const hub = createHub(databasePath);
    hub.repo.db.transaction(() => hub.search.rebuild())();
    const backup = new BackupService(hub);
    await backup.daily();
    const window = new BrowserWindow({
        width: 1360, height: 900, minWidth: 960, minHeight: 660, backgroundColor: '#F5F7FA',
        title: 'DevTrail · 开发轨迹', autoHideMenuBar: true,
        webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    const rendererFile = join(__dirname, '../renderer/index.html');
    // Chromium can uppercase the drive letter when loading a local file in Windows.
    const normalizeDrive = (path: string) => process.platform === 'win32'
        ? path.replace(/^[a-z](?=:)/i, drive => drive.toUpperCase()) : path;
    const trustedRendererFile = normalizeDrive(rendererFile);
    const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined;
    const trusted = (url: string): boolean => {
        try {
            const parsed = new URL(url);
            return devUrl ? parsed.origin === new URL(devUrl).origin
                : parsed.protocol === 'file:' && parsed.search === '' && normalizeDrive(fileURLToPath(parsed)) === trustedRendererFile;
        } catch { return false; }
    };
    const scriptSources = devUrl ? "'self' 'nonce-project-hub-development'" : "'self'";
    const connectSources = devUrl ? "'self' ws://localhost:* ws://127.0.0.1:*" : "'self'";
    const csp = `default-src 'self'; script-src ${scriptSources}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src ${connectSources}; object-src 'none'; base-uri 'none'; frame-src 'none'`;
    window.webContents.on('preload-error', (_event, _path, error) => console.error('[preload-error]', error));
    window.webContents.on('did-fail-load', (_event, code, description) => console.error('[did-fail-load]', code, description));
    window.webContents.on('console-message', (_event, level, message) => {
        if (level === 3) console.error('[renderer-error]', message);
    });
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } }));
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event, url) => { if (!trusted(url)) event.preventDefault(); });
    registerIpc(window, hub, backup, trusted);
    let dirty = false;
    ipcMain.on('hub:dirty', (event, value) => { if (event.sender === window.webContents && trusted(event.senderFrame?.url ?? '')) dirty = value === true; });
    window.on('close', event => {
        if (backup.busy) { event.preventDefault(); return; }
        if (dirty && dialog.showMessageBoxSync(window, {
            type: 'warning', title: '有未保存的修改', message: '返回编辑器保存，或放弃修改后关闭？',
            buttons: ['返回编辑器', '放弃并关闭'], defaultId: 0, cancelId: 0
        }) === 0) event.preventDefault();
    });
    app.on('second-instance', () => { if (window.isMinimized()) window.restore(); window.focus(); });
    window.on('closed', () => { if (hub.repo.db.open) hub.repo.db.close(); });
    if (devUrl) await window.loadURL(devUrl); else await window.loadFile(rendererFile);
    app.on('window-all-closed', () => app.quit());
}).catch(error => { dialog.showErrorBox('启动失败', String(error)); app.exit(1); });
