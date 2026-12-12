import isElectron from 'is-electron';

import { useWindowSettings } from '/@/renderer/store';
import { Platform } from '/@/shared/types/types';

export const useShouldPadTitlebar = () => {
    const { windowBarStyle } = useWindowSettings();

    return isElectron() && windowBarStyle === Platform.WEB;
};
