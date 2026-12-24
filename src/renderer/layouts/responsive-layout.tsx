import isElectron from 'is-electron';
import {
    type ComponentType,
    createElement,
    useCallback,
    useEffect,
    useMemo,
    useState,
} from 'react';
import { useNavigate } from 'react-router';

import { useGarbageCollection } from '/@/renderer/hooks/use-garbage-collection';
import { HotkeyItem, useHotkeys } from '/@/renderer/hooks/use-hotkeys';
import { useIsMobile } from '/@/renderer/hooks/use-is-mobile';
import { DefaultLayout } from '/@/renderer/layouts/default-layout';
import { goBack } from '/@/renderer/router/back-closes-fullscreen';
import { AppRoute } from '/@/renderer/router/routes';
import {
    useCommandPaletteState,
    useHotkeyBindings,
    useLayoutHotkeyBindings,
    useSettingsStoreActions,
    useZoomFactor,
} from '/@/renderer/store';
import { createLazyLoader, useLazyValue } from '/@/renderer/utils/lazy-loader';
import { Spinner } from '/@/shared/components/spinner/spinner';

type CommandPaletteComponent = ComponentType<{
    modalProps: {
        handlers: { close: () => void; open: () => void; toggle: () => void };
        opened: boolean;
    };
}>;
type MobileLayoutComponent = ComponentType<{ shell?: boolean }>;

const mobileLayoutLoader = createLazyLoader<MobileLayoutComponent>(() =>
    import('/@/renderer/layouts/mobile-layout/mobile-layout').then((module) => module.MobileLayout),
);

const commandPaletteLoader = createLazyLoader<CommandPaletteComponent>(() =>
    import('/@/renderer/features/search/components/command-palette').then(
        (module) => module.CommandPalette,
    ),
);

const appTrackerLoader = createLazyLoader<ComponentType>(() =>
    import('/@/renderer/features/analytics/hooks/use-app-tracker').then((module) => {
        const AppTracker: ComponentType = () => {
            module.useAppTracker();
            return null;
        };
        return AppTracker;
    }),
);

interface ResponsiveLayoutProps {
    shell?: boolean;
}

const ResponsiveLayoutBase = ({ shell }: ResponsiveLayoutProps) => {
    const isMobile = useIsMobile();
    const MobileLayout = useLazyValue(mobileLayoutLoader, {
        enabled: isMobile,
        label: 'mobile layout',
    });

    if (isMobile) {
        return MobileLayout ? createElement(MobileLayout, { shell }) : <Spinner container />;
    }

    return <DefaultLayout shell={shell} />;
};

const DeferredAppTracker = () => {
    const [umamiReady, setUmamiReady] = useState(() => {
        const win = window as Window & { __feishinUmamiLoaded?: boolean; umami?: unknown };
        return Boolean(win.umami || win.__feishinUmamiLoaded);
    });

    useEffect(() => {
        if (umamiReady) return undefined;

        const handleLoaded = () => setUmamiReady(true);
        window.addEventListener('feishin:umami-loaded', handleLoaded, { once: true });
        return () => window.removeEventListener('feishin:umami-loaded', handleLoaded);
    }, [umamiReady]);

    const Tracker = useLazyValue(appTrackerLoader, {
        enabled: umamiReady,
        label: 'analytics tracker',
    });

    return Tracker ? createElement(Tracker) : null;
};

export const ResponsiveLayout = ({ shell }: ResponsiveLayoutProps) => {
    return (
        <>
            <DeferredAppTracker />
            <ResponsiveLayoutBase shell={shell} />
            <LayoutHotkeys />
            <GarbageCollection />
        </>
    );
};

const localSettings = isElectron() ? window.api.localSettings : null;

const LayoutHotkeys = () => {
    const navigate = useNavigate();
    const zoomFactor = useZoomFactor();
    const { setSettings } = useSettingsStoreActions();
    const bindings = useLayoutHotkeyBindings();
    // Fallback '/' search key, unless the user already bound '/' to something
    const slashBound = Object.values(useHotkeyBindings()).some((binding) => binding.hotkey === '/');
    const { close, open, opened, toggle } = useCommandPaletteState();

    // Preload and mount CommandPalette with opened={false} on idle so first open has
    // zero Suspense delay and preserves Mantine's initial transition and focus return.
    const Palette = useLazyValue(commandPaletteLoader, {
        enabled: opened,
        idle: true,
        label: 'command palette',
    });

    const handlers = useMemo(
        () => ({
            close,
            open,
            toggle,
        }),
        [close, open, toggle],
    );

    const updateZoom = useCallback(
        (increase: number) => {
            const newVal = zoomFactor + increase;
            if (newVal > 300 || newVal < 50 || !localSettings) return;

            setSettings({
                general: {
                    zoomFactor: newVal,
                },
            });
            localSettings?.setZoomFactor(newVal);
        },
        [setSettings, zoomFactor],
    );

    useEffect(() => {
        if (localSettings) {
            localSettings?.setZoomFactor(zoomFactor);
        }
    }, [zoomFactor]);

    const hotkeys = useMemo<HotkeyItem[]>(
        () => [
            [bindings.globalSearch.hotkey, open],
            ...(slashBound ? [] : ([['/', open]] as HotkeyItem[])),
            [bindings.browserBack.hotkey, goBack],
            [bindings.browserForward.hotkey, () => navigate(1)],
            [bindings.navigateHome.hotkey, () => navigate(AppRoute.HOME)],
            ...(localSettings
                ? ([
                      [bindings.zoomIn.hotkey, () => updateZoom(5)],
                      [bindings.zoomOut.hotkey, () => updateZoom(-5)],
                  ] as HotkeyItem[])
                : []),
        ],
        [bindings, navigate, open, slashBound, updateZoom],
    );

    const modalProps = useMemo(
        () => ({
            handlers,
            opened,
        }),
        [handlers, opened],
    );

    useHotkeys(hotkeys);

    return Palette ? createElement(Palette, { modalProps }) : null;
};

const GarbageCollection = () => {
    useGarbageCollection();
    return null;
};
