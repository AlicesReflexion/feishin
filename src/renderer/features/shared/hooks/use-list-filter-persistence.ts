import { useLocalStorage } from '/@/shared/hooks/use-local-storage';
import { ItemListKey } from '/@/shared/types/types';

export interface ListFilterPersistence {
    [listKey: string]: {
        [filterKey: string]: string | undefined;
    };
}

const getPersistenceKey = (serverId: string) => {
    return `${serverId}-filters`;
};

// Non-hook read of the same storage, for code outside React (e.g. prefetching a list)
export const getPersistedListFilters = (serverId: string, listKey: ItemListKey) => {
    try {
        const stored = JSON.parse(localStorage.getItem(getPersistenceKey(serverId)) || '{}');
        return (stored as ListFilterPersistence)?.[listKey] ?? {};
    } catch {
        return {};
    }
};

export const useListFilterPersistence = (serverId: string, listKey: ItemListKey) => {
    const [persistedFilters, setPersistedFilters] = useLocalStorage<ListFilterPersistence>({
        defaultValue: {},
        key: getPersistenceKey(serverId),
    });

    const getFilter = (filterKey: string): string | undefined => {
        return persistedFilters?.[listKey]?.[filterKey];
    };

    const setFilter = (filterKey: string, value: string) => {
        setPersistedFilters((prev) => ({
            ...prev,
            [listKey]: {
                ...prev[listKey],
                [filterKey]: value,
            },
        }));
    };

    return {
        getFilter,
        setFilter,
    };
};
