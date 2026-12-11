import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('capture', {
  push: (pcm: ArrayBuffer): void => {
    ipcRenderer.send('voice:pcm', pcm);
  },
  ready: (): void => {
    ipcRenderer.send('voice:capture-ready');
  },
  denied: (reason: string): void => {
    ipcRenderer.send('voice:capture-denied', reason.slice(0, 200));
  },
  onCommand: (cb: (command: 'start' | 'stop') => void): void => {
    ipcRenderer.on('voice:capture-cmd', (_event, command: unknown) => {
      if (command === 'start' || command === 'stop') cb(command);
    });
  }
});
