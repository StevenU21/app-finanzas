import { app, BrowserWindow, dialog, ipcMain, type SaveDialogOptions } from 'electron';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

const STATE_FILE_NAME = 'finanzameta-state.json';
const MAX_STATE_CHARS = 20 * 1024 * 1024;
const DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL'];

interface BackupExportPayload {
  filename: string;
  content: string;
}

interface BackupExportResult {
  saved: boolean;
  canceled: boolean;
  filePath?: string;
}

let mainWindow: BrowserWindow | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function getStateFilePath(): string {
  return path.join(app.getPath('userData'), STATE_FILE_NAME);
}

function isErrnoException(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === 'object' && error !== null && 'code' in error;
}

function isBackupExportPayload(payload: unknown): payload is BackupExportPayload {
  if (typeof payload !== 'object' || payload === null) {
    return false;
  }
  const candidate = payload as Record<string, unknown>;
  return typeof candidate['filename'] === 'string' && typeof candidate['content'] === 'string';
}

async function writeStateAtomically(serialized: string): Promise<void> {
  const filePath = getStateFilePath();
  const dirPath = path.dirname(filePath);
  const tmpPath = `${filePath}.tmp`;

  await fs.mkdir(dirPath, { recursive: true });
  try {
    await fs.writeFile(tmpPath, serialized, 'utf-8');
    await fs.rename(tmpPath, filePath);
  } catch (error) {
    try {
      await fs.unlink(tmpPath);
    } catch {
      // Ignore cleanup errors if temp file was not created or already moved
    }
    throw error;
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('storage:read', async (): Promise<string | null> => {
    try {
      return await fs.readFile(getStateFilePath(), 'utf-8');
    } catch (error) {
      if (isErrnoException(error) && error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  });

  ipcMain.handle('storage:write', (_event, serialized: unknown): Promise<void> => {
    if (typeof serialized !== 'string') {
      return Promise.reject(new TypeError('Expected serialized state to be a string.'));
    }
    if (serialized.length > MAX_STATE_CHARS) {
      return Promise.reject(new RangeError('Serialized state exceeds maximum allowed size.'));
    }

    const nextWrite = writeQueue.then(() => writeStateAtomically(serialized));
    writeQueue = nextWrite.catch(() => {
      // Keep the serialized queue healthy if a single write fails
    });
    return nextWrite;
  });

  ipcMain.handle('app:quit', (): void => {
    app.quit();
  });

  ipcMain.handle('backup:export', async (_event, payload: unknown): Promise<BackupExportResult> => {
    if (!isBackupExportPayload(payload)) {
      throw new TypeError('Invalid backup export payload.');
    }

    const safeName = path.basename(payload.filename).trim() || 'finanzameta-backup.json';
    const options: SaveDialogOptions = {
      title: 'Guardar respaldo de FinanzaMeta',
      defaultPath: path.join(app.getPath('documents'), safeName),
      filters: [{ name: 'Respaldo FinanzaMeta (JSON)', extensions: ['json'] }],
    };

    const result =
      mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showSaveDialog(mainWindow, options)
        : await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) {
      return { saved: false, canceled: true };
    }

    await fs.writeFile(result.filePath, payload.content, 'utf-8');
    return { saved: true, canceled: false, filePath: result.filePath };
  });
}

function createMainWindow(): BrowserWindow {
  const indexHtmlPath = path.join(__dirname, '..', 'dist', 'index.html');
  const indexFileUrl = pathToFileURL(indexHtmlPath).href;
  const devOrigin = DEV_SERVER_URL ? new URL(DEV_SERVER_URL).origin : null;

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    fullscreen: true,
    title: 'FinanzaMeta',
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (devOrigin) {
      try {
        if (new URL(targetUrl).origin === devOrigin) {
          return;
        }
      } catch {
        // Fall through to prevent navigation
      }
      event.preventDefault();
      return;
    }

    if (targetUrl !== indexFileUrl && !targetUrl.startsWith(`${indexFileUrl}#`)) {
      event.preventDefault();
    }
  });

  if (DEV_SERVER_URL) {
    void win.loadURL(DEV_SERVER_URL);
  } else {
    void win.loadFile(indexHtmlPath);
  }

  return win;
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });

  void app.whenReady().then(() => {
    registerIpcHandlers();
    mainWindow = createMainWindow();
  });
}
