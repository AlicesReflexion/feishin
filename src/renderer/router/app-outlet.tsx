import { useEffect, useMemo } from 'react';
import { Navigate, Outlet } from 'react-router';
import { shallow } from 'zustand/shallow';

import { normalizeServerUrl } from '/@/renderer/features/action-required/utils/server-lock';
import { isServerLock } from '/@/renderer/features/action-required/utils/window-properties';
import { usePageHistory } from '/@/renderer/router/page-history';
import { AppRoute } from '/@/renderer/router/routes';
import { useAuthStore, useAuthStoreActions } from '/@/renderer/store';

export const AppOutlet = () => {
    usePageHistory();
    const currentServer = useAuthStore(
        (state) =>
            state.currentServer
                ? {
                      credential: state.currentServer.credential,
                      id: state.currentServer.id,
                      url: state.currentServer.url,
                  }
                : null,
        shallow,
    );
    const { setCurrentServer, updateServer } = useAuthStoreActions();

    const hasServerLockMismatch = useMemo(() => {
        if (!isServerLock() || !currentServer || !window.SERVER_URL) {
            return false;
        }

        const configuredUrl = normalizeServerUrl(window.SERVER_URL);
        const persistedUrl = normalizeServerUrl(currentServer.url);

        return configuredUrl !== persistedUrl;
    }, [currentServer]);

    const hasMissingCredentials = Boolean(currentServer && !currentServer.credential);

    useEffect(() => {
        if (hasServerLockMismatch && currentServer && window.SERVER_URL) {
            // First, so nothing goes to the new address with the old password
            setCurrentServer(null);
            updateServer(currentServer.id, {
                url: normalizeServerUrl(window.SERVER_URL),
            });
        }
    }, [currentServer, hasServerLockMismatch, setCurrentServer, updateServer]);

    // Clear selection when credentials were wiped but currentServer was left set
    useEffect(() => {
        if (hasMissingCredentials) {
            setCurrentServer(null);
        }
    }, [currentServer?.id, hasMissingCredentials, setCurrentServer]);

    const isActionsRequired = !currentServer || hasServerLockMismatch || hasMissingCredentials;

    if (isActionsRequired) {
        return <Navigate replace to={AppRoute.ACTION_REQUIRED} />;
    }

    return <Outlet />;
};
