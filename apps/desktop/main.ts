import { app, BrowserWindow, dialog, ipcMain, Menu, session } from 'electron';
import { existsSync, mkdirSync, copyFileSync, constants } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Studio, InputError } from '@studio/engine';
import { tree, preview } from '@studio/workspace';
import { artifact } from './artifacts.ts';
import { writeArchive } from './archive.ts';
import { parseRequest } from '@studio/contracts/ipc';
import type { IpcMainEvent, IpcMainInvokeEvent, Event as DesktopEvent } from 'electron';

const folder = fileURLToPath(new URL('.', import.meta.url));
const index = join(folder, 'index.html');
const userRoot = resolve(process.env.STUDIO_DATA || join(app.getPath('appData'), 'AI Studio'));
process.umask(0o077);
app.setName('AI Studio');
mkdirSync(userRoot, { recursive: true, mode: 0o700 });
app.setPath('userData', userRoot);
let studio: Studio;
let win: BrowserWindow | null = null;
let closing = false;
let changeTimer: ReturnType<typeof setTimeout> | undefined;
function changed() {
  if (changeTimer || closing) return;
  changeTimer = setTimeout(() => {
    changeTimer = undefined;
    if (win && !win.isDestroyed()) win.webContents.send('studio:change', studio.generation);
  }, 75);
}
function flushDraft() {
  const sender = win?.webContents;
  if (!sender || sender.isDestroyed()) return;
  return new Promise<void>((resolve) => {
    function done(event?: IpcMainEvent) {
      if (event && event.sender !== sender) return;
      clearTimeout(timer);
      ipcMain.removeListener('studio:draft-ready', done);
      resolve();
    }
    // An unresponsive renderer must not block shutdown.
    const timer = setTimeout(done, 1000);
    ipcMain.on('studio:draft-ready', done);
    sender.send('studio:flush-draft');
  });
}
function shutdown(e: DesktopEvent) {
  if (!studio) return;
  e.preventDefault();
  if (closing) return;
  closing = true;
  clearTimeout(changeTimer);
  Promise.allSettled([flushDraft(), studio.shutdown()]).then(() => app.exit(0));
}
function openWindow() {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  win = new BrowserWindow({
    width: 1240,
    height: 806,
    minWidth: 880,
    minHeight: 660,
    title: 'AI Studio',
    backgroundColor: '#b7dab1',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(folder, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  win.once('ready-to-show', () => win?.show());
  win.on('close', shutdown);
  win.on('closed', () => {
    win = null;
  });
  win.loadFile(index);
}
async function invoke(event: IpcMainInvokeEvent, raw: unknown) {
  if (
    closing ||
    !win ||
    event.sender !== win.webContents ||
    event.senderFrame !== win.webContents.mainFrame ||
    event.senderFrame.url !== pathToFileURL(index).href
  )
    return { error: '잘못된 호출입니다.' };
  try {
    const d = parseRequest(raw);
    if (!d) return { error: '요청 형식이나 길이를 확인하세요.' };
    if (d.action === 'chatImage') return studio.readChatImage(d.roomId, d.messageId, d.id);
    if (d.action === 'state') return d.since === studio.generation ? null : studio.snapshot(d.since);
    if (d?.action === 'artifact' || d?.action === 'openDesk') return await artifact(studio, win, d);
    if (d?.action === 'manuscript') {
      if (d.op !== 'export') return studio.manuscript(d);
      const selected = await dialog.showOpenDialog(win, {
        title: '창작 기록을 보관할 위치',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (selected.canceled || !selected.filePaths.length) return { cancelled: true };
      const record = studio.manuscript({ ...d, op: 'export' });
      if (record.versions.at(-1)?.version !== d.version)
        return { error: '저장된 버전이 달라졌어요. 다시 불러온 뒤 내보내세요.' };
      return await writeArchive(selected.filePaths[0], record, d.includePrompts === true);
    }
    if (d.action === 'choose') {
      const r = await dialog.showOpenDialog(win, {
        title: '작업할 프로젝트 등록',
        properties: ['openDirectory'],
      });
      return { path: r.filePaths[0] || '' };
    }
    if (d.action === 'tree' || d.action === 'preview') {
      const p = studio.project(d.projectId);
      return d.action === 'tree' ? await tree(p, d.path, d.offset) : await preview(p, d.path);
    }
    const id = await studio.action(d);
    return { id, state: studio.snapshot(d.since) };
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    console.error('studio', error instanceof Error ? error.name : 'unknown');
    return { error: '처리하지 못했습니다. 폴더 경로와 접근 권한을 확인하세요.' };
  }
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (studio) openWindow();
  });
  app
    .whenReady()
    .then(() => {
      const db = join(userRoot, 'studio.sqlite');
      const legacy =
        process.env.STUDIO_IMPORT ||
        (!app.isPackaged && !process.env.STUDIO_DATA ? resolve(folder, '../.data/studio.sqlite') : '');
      if (legacy && existsSync(legacy) && !existsSync(db))
        copyFileSync(legacy, db, constants.COPYFILE_EXCL);
      studio = new Studio(db, { onChange: changed });
      ipcMain.handle('studio:request', invoke);
      session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
      session.defaultSession.setPermissionCheckHandler(() => false);
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
          { role: 'editMenu' },
          {
            label: '보기',
            submenu: [
              { role: 'resetZoom' },
              { role: 'zoomIn' },
              { role: 'zoomOut' },
              { role: 'togglefullscreen' },
            ],
          },
          { role: 'windowMenu' },
        ]),
      );
      openWindow();
      studio.refresh();
      app.on('activate', openWindow);
    })
    .catch((e) => {
      dialog.showErrorBox('AI Studio를 열 수 없습니다', e.message);
      app.exit(1);
    });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', shutdown);
}
