const { contextBridge, ipcRenderer } = require('electron');
let flushDraft;
ipcRenderer.on('studio:flush-draft', async () => {
  try {
    await flushDraft?.();
  } finally {
    ipcRenderer.send('studio:draft-ready');
  }
});
contextBridge.exposeInMainWorld('studio', {
  request: (value) => ipcRenderer.invoke('studio:request', value),
  onDraftFlush: (fn) => {
    flushDraft = fn;
    return () => {
      if (flushDraft === fn) flushDraft = undefined;
    };
  },
  onChange: (fn) => {
    const handler = (_event, generation) => fn(generation);
    ipcRenderer.on('studio:change', handler);
    return () => ipcRenderer.removeListener('studio:change', handler);
  },
});
