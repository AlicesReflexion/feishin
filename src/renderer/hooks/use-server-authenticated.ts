import { isAxiosError } from 'axios';
import isEqual from 'lodash/isEqual';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { api } from '/@/renderer/api';
import { controller } from '/@/renderer/api/controller';
import { AppRoute } from '/@/renderer/router/routes';
import { getServerById, useAuthStoreActions, useCurrentServerId } from '/@/renderer/store';
import { logger } from '/@/renderer/utils/logger';
import { toast } from '/@/shared/components/toast/toast';
import { AuthState } from '/@/shared/types/types';

const MAX_NETWORK_RETRIES = 1;
const NETWORK_RETRY_DELAY_MS = 500;

const isNetworkError = (error: any): boolean => {
    const message =
        error.message && typeof error.message === 'string' ? (error.message as string) : null;
    const messageLower = message?.toLowerCase();

    if (messageLower?.includes('network') || messageLower?.includes('timeout')) {
        return true;
    }

    return (
        isAxiosError(error) &&
        (error.code === 'ERR_NETWORK' ||
            error.code === 'ECONNABORTED' ||
            error.code === 'ETIMEDOUT' ||
            !navigator.onLine)
    );
};

type ServerWithAuth = NonNullable<ReturnType<typeof getServerById>>;

const hasPersistedCredentials = (server: ServerWithAuth) =>
    Boolean(server.url && server.credential && (server.userId || server.username));

export const useServerAuthenticated = () => {
    const priorServerId = useRef<string | undefined>(undefined);
    // Bumped on every new auth attempt so a superseded attempt never writes state or retries
    const authAttemptIdRef = useRef(0);
    const serverId = useCurrentServerId();
    const [ready, setReady] = useState(AuthState.LOADING);
    const navigate = useNavigate();
    const navigateRef = useRef(navigate);
    const retryCountRef = useRef<number>(0);

    const { setCurrentServer, updateServer } = useAuthStoreActions();

    useEffect(() => {
        navigateRef.current = navigate;
    }, [navigate]);

    const refreshServerInfo = useCallback(
        async (serverWithAuth: ServerWithAuth, isCurrent: () => boolean) => {
            try {
                const serverInfo = await controller.getServerInfo({
                    apiClientProps: {
                        serverId: serverWithAuth.id,
                    },
                });

                if (serverInfo && serverInfo.id === serverWithAuth.id) {
                    const { features, version } = serverInfo;
                    const currentServer = getServerById(serverWithAuth.id);

                    if (
                        isCurrent() &&
                        currentServer &&
                        (version !== currentServer.version ||
                            !isEqual(features, currentServer.features))
                    ) {
                        updateServer(serverWithAuth.id, {
                            features,
                            version,
                        });
                    }
                }
            } catch (serverInfoError) {
                // Log but don't fail authentication if server info fetch fails
                logger.warn('Server info fetch failed after auth', {
                    action: 'server_info_fetch_failed',
                    error: (serverInfoError as Error).message,
                    serverId: serverWithAuth.id,
                    serverName: serverWithAuth.name,
                });
            }
        },
        [updateServer],
    );

    const authenticateServer = useCallback(
        async (serverWithAuth: ServerWithAuth, attemptId: number, retryAttempt = 0) => {
            // Ignore results if the user switched servers (or re-logged in) while in flight
            const isCurrent = () => authAttemptIdRef.current === attemptId;

            try {
                // With persisted credentials, show the app shell right away and validate in
                // the background. A failure below still runs the re-auth / logout path.
                setReady(
                    hasPersistedCredentials(serverWithAuth) ? AuthState.VALID : AuthState.LOADING,
                );

                // Use userId if available, otherwise fall back to username
                const userId = serverWithAuth.userId || serverWithAuth.username;

                if (!userId) {
                    throw new Error('No user ID or username available');
                }

                // Check that the current credentials are still valid
                logger.info('Authenticating server', {
                    method: 'getUserInfo',
                    serverId: serverWithAuth.id,
                    serverName: serverWithAuth.name,
                    serverType: serverWithAuth.type,
                });

                const userInfo = await api.controller.getUserInfo({
                    apiClientProps: {
                        serverId: serverWithAuth.id,
                    },
                    query: {
                        id: userId,
                        username: serverWithAuth.username,
                    },
                });

                if (!userInfo) {
                    throw new Error('Failed to get user info');
                }

                if (!isCurrent()) return;

                // Update server with user info (in case isAdmin changed)
                updateServer(serverWithAuth.id, {
                    isAdmin: userInfo.isAdmin,
                });

                await refreshServerInfo(serverWithAuth, isCurrent);

                logger.info('Server authentication successful', {
                    isAdmin: userInfo.isAdmin,
                    method: 'getUserInfo',
                    serverId: serverWithAuth.id,
                    serverName: serverWithAuth.name,
                    serverType: serverWithAuth.type,
                    userId: userInfo.id,
                });

                if (isCurrent()) setReady(AuthState.VALID);
                return;
            } catch (error) {
                if (!isCurrent()) return;

                const errorMessage = (error as Error).message || 'Authentication failed';
                const isNetwork = isNetworkError(error);

                // If it's a network error and we haven't exhausted retries, retry
                if (isNetwork && retryAttempt < MAX_NETWORK_RETRIES) {
                    const nextRetry = retryAttempt + 1;

                    logger.warn('Server authentication failed', {
                        action: 'network_error_retry',
                        attempt: nextRetry,
                        error: errorMessage,
                        maxRetries: MAX_NETWORK_RETRIES,
                        retryDelayMs: NETWORK_RETRY_DELAY_MS,
                        serverId: serverWithAuth.id,
                        serverName: serverWithAuth.name,
                        serverType: serverWithAuth.type,
                    });

                    // Wait before retrying
                    await new Promise((resolve) => setTimeout(resolve, NETWORK_RETRY_DELAY_MS));

                    if (!isCurrent()) return;

                    // Retry authentication
                    // eslint-disable-next-line react-hooks/immutability
                    return authenticateServer(serverWithAuth, attemptId, nextRetry);
                }

                // If network error and retries exhausted, redirect to no-network page
                if (isNetwork && retryAttempt >= MAX_NETWORK_RETRIES) {
                    logger.error('Server authentication failed', {
                        action: 'network_error_max_retries_exceeded',
                        attempts: retryAttempt + 1,
                        error: errorMessage,
                        serverId: serverWithAuth.id,
                        serverName: serverWithAuth.name,
                        serverType: serverWithAuth.type,
                    });

                    // Don't clear credentials on network failure - preserve them for when network returns
                    setReady(AuthState.INVALID);
                    navigateRef.current(AppRoute.NO_NETWORK, { replace: true });
                    return;
                }

                // For non-network errors, handle normally
                logger.error('Server authentication failed', {
                    error: errorMessage,
                    serverId: serverWithAuth.id,
                    serverName: serverWithAuth.name,
                    serverType: serverWithAuth.type,
                });

                toast.error({
                    message: errorMessage,
                });

                // Log the user out by setting current server to null
                setCurrentServer(null);
                setReady(AuthState.INVALID);
            }
        },
        [refreshServerInfo, updateServer, setCurrentServer],
    );

    useEffect(() => {
        if (!serverId) {
            logger.info('Server authentication invalid', {
                reason: 'No server selected',
            });
            setReady(AuthState.INVALID);
            // Logging back into the same server must re-validate
            priorServerId.current = undefined;
            authAttemptIdRef.current += 1;
            return;
        }

        if (priorServerId.current !== serverId) {
            const serverWithAuth = getServerById(serverId);
            priorServerId.current = serverId;
            authAttemptIdRef.current += 1;
            retryCountRef.current = 0; // Reset retry count when server changes

            if (!serverWithAuth) {
                logger.error('Server authentication error', {
                    reason: 'Server not found in store',
                    serverId,
                });
                setReady(AuthState.INVALID);
                return;
            }

            authenticateServer(serverWithAuth, authAttemptIdRef.current).catch(console.error);
        }
    }, [authenticateServer, serverId]);

    return ready;
};
