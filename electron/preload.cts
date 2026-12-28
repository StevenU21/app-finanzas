import { contextBridge, ipcRenderer } from 'electron';

interface BackupExportResult {
  saved: boolean;
  canceled: boolean;
  filePath?: string;
}

const electronAPI = {
  isElectron: true as const,
  readState: (): Promise<string | null> => ipcRenderer.invoke('storage:read') as Promise<string | null>,
  writeState: (serialized: string): Promise<void> =>
    ipcRenderer.invoke('storage:write', serialized) as Promise<void>,
  exportBackup: (filename: string, content: string): Promise<BackupExportResult> =>
    ipcRenderer.invoke('backup:export', { filename, content }) as Promise<BackupExportResult>,
  quitApp: (): Promise<void> => ipcRenderer.invoke('app:quit') as Promise<void>,
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
