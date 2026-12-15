import { ipcRenderer } from 'electron';

export const visualizer = {
    onSpectrum: (cb: (db: number[]) => void) => {
        const listener = (_event: Electron.IpcRendererEvent, db: number[]) => cb(db);
        ipcRenderer.on('player-spectrum', listener);
        return () => {
            ipcRenderer.removeListener('player-spectrum', listener);
        };
    },
    setSpectrumVisible: (visible: boolean, playing: boolean) => {
        ipcRenderer.send('player-spectrum-visible', visible, playing);
    },
};

export type VisualizerApi = typeof visualizer;
