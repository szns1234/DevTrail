import { contextBridge, ipcRenderer } from 'electron';
import type { HubApi } from '../shared/types';

async function invoke(name: string, input?: unknown): Promise<any> {
    const result = await ipcRenderer.invoke('hub:' + name, input);
    if (!result.ok) throw new Error(result.error);
    return result.value;
}
const api: HubApi = {
    snapshot: () => invoke('snapshot'), save: input => invoke('save', input),
    accountList: projectId => invoke('accountList', projectId),
    accountSave: input => invoke('accountSave', input), accountDelete: input => invoke('accountDelete', input),
    pathSave: input => invoke('pathSave', input), pathDelete: id => invoke('pathDelete', id),
    chooseDirectory: () => invoke('chooseDirectory'), openPath: id => invoke('openPath', id),
    copyPath: id => invoke('copyPath', id), pathCheck: path => invoke('pathCheck', path),
    remove: input => invoke('remove', input), taxonomy: input => invoke('taxonomy', input),
    moveProjects: input => invoke('moveProjects', input),
    search: input => invoke('search', input), settings: input => invoke('settings', input),
    backup: () => invoke('backup'), restore: () => invoke('restore'),
    rebuildSearch: () => invoke('rebuildSearch'), openDataDirectory: () => invoke('openDataDirectory'),
    setDirty: dirty => ipcRenderer.send('hub:dirty', dirty)
};
contextBridge.exposeInMainWorld('hub', api);
