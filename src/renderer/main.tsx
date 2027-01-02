import {
    PersistedClient,
    Persister,
    PersistQueryClientProvider,
} from '@tanstack/react-query-persist-client';
import { del, get, set } from 'idb-keyval';
import { createRoot } from 'react-dom/client';

import { App } from '/@/renderer/app';
import { queryClient } from '/@/renderer/lib/react-query';

const getVersion = ({ clientState: { mutations, queries } }: PersistedClient) =>
    JSON.stringify([
        queries.map(({ queryHash, state }) => [
            queryHash,
            state.dataUpdatedAt,
            // They are loaded again after the next start, if that was not done before
            state.isInvalidated,
        ]),
        mutations.map(({ mutationKey, state }) => [mutationKey, state.submittedAt]),
    ]);

function createIDBPersister(idbValidKey: IDBValidKey = 'reactQuery') {
    // Saving is asked for when any query changes, but only the lyrics are saved. Writing them all takes
    // long enough to drop frames.
    let savedVersion: string | undefined;

    return {
        persistClient: async (client: PersistedClient) => {
            const version = getVersion(client);
            if (version === savedVersion) return;
            savedVersion = version;
            await set(idbValidKey, client).catch(() => {
                savedVersion = undefined;
            });
        },
        removeClient: async () => {
            savedVersion = undefined;
            await del(idbValidKey);
        },
        restoreClient: async () => {
            const client = await get<PersistedClient>(idbValidKey);
            if (client) savedVersion = getVersion(client);
            return client;
        },
    } as Persister;
}

const indexedDbPersister = createIDBPersister('feishin');

createRoot(document.getElementById('root')!).render(
    <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
            buster: 'feishin',
            dehydrateOptions: {
                shouldDehydrateQuery: (query) => {
                    const isSuccess = query.state.status === 'success';
                    const isLyricsQueryKey =
                        query.queryKey.includes('song') &&
                        query.queryKey.includes('lyrics') &&
                        query.queryKey.includes('select');

                    return isSuccess && isLyricsQueryKey;
                },
            },
            hydrateOptions: {
                defaultOptions: {
                    queries: {
                        gcTime: Infinity,
                    },
                },
            },
            maxAge: Infinity,
            persister: indexedDbPersister,
        }}
    >
        <App />
    </PersistQueryClientProvider>,
);
