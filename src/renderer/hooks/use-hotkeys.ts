import {
    type HotkeyItem as MantineHotkeyItem,
    useHotkeys as useMantineHotkeys,
} from '@mantine/hooks';
import { useContext, useMemo } from 'react';

import { PageContext } from '/@/renderer/router/page-context';
import { useAppStore } from '/@/renderer/store';
import { withPhysicalKeys } from '/@/shared/utils/hotkeys';

const EMPTY_HOTKEYS: MantineHotkeyItem[] = [];

export const useHotkeys = (
    hotkeys: MantineHotkeyItem[],
    tagsToIgnore?: string[],
    triggerOnContentEditable?: boolean,
) => {
    const commandPaletteOpened = useAppStore((state) => state.commandPalette.opened);
    const { isActive } = useContext(PageContext);
    const physicalHotkeys = useMemo(
        () =>
            withPhysicalKeys(hotkeys).map(([key, handler, options]): MantineHotkeyItem => [
                key,
                (event) => {
                    // The same key may belong to the page in front
                    if (!isActive()) return;
                    if (options?.preventDefault !== false) event.preventDefault();
                    handler(event);
                },
                { ...options, preventDefault: false },
            ]),
        [hotkeys, isActive],
    );

    useMantineHotkeys(
        commandPaletteOpened ? EMPTY_HOTKEYS : physicalHotkeys,
        tagsToIgnore,
        triggerOnContentEditable,
    );
};

export type HotkeyItem = MantineHotkeyItem;
