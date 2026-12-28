export interface ElectronBackupExportResult {
  readonly saved: boolean;
  readonly canceled: boolean;
  readonly filePath?: string;
}

export interface ElectronAPI {
  readonly isElectron: true;
  readState(): Promise<string | null>;
  writeState(serialized: string): Promise<void>;
  exportBackup(filename: string, content: string): Promise<ElectronBackupExportResult>;
  quitApp(): Promise<void>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
