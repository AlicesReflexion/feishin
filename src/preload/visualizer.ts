import { ipcRenderer } from 'electron';

const setLocalSurfaceVisible = (visible: boolean) => {
    ipcRenderer.send('visualizer-set-local-surface-visible', visible);
};

export const visualizer = {
    onSpectrum: (cb: (db: number[]) => void) => {
        const listener = (_event: Electron.IpcRendererEvent, db: number[]) => cb(db);
        ipcRenderer.on('player-spectrum', listener);
        return () => {
            ipcRenderer.removeListener('player-spectrum', listener);
        };
    },
    setLocalSurfaceVisible,
    setSpectrumVisible: (visible: boolean, playing: boolean) => {
        ipcRenderer.send('player-spectrum-visible', visible, playing);
    },
};

export type VisualizerApi = typeof visualizer;
