import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
type Flush = () => void | Promise<void>;
let flushDraft: Flush | undefined;
ipcRenderer.on('studio:flush-draft', async () => {
  try {
    await flushDraft?.();
  } finally {
    ipcRenderer.send('studio:draft-ready');
  }
});
contextBridge.exposeInMainWorld('studio', {
  request: (value: unknown) => ipcRenderer.invoke('studio:request', value),
  onDraftFlush: (fn: Flush) => {
    flushDraft = fn;
    return () => {
      if (flushDraft === fn) flushDraft = undefined;
    };
  },
  onChange: (fn: (generation: number) => void) => {
    const handler = (_event: IpcRendererEvent, generation: number) => fn(generation);
    ipcRenderer.on('studio:change', handler);
    return () => ipcRenderer.removeListener('studio:change', handler);
  },
});
