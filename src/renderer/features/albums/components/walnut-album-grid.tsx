import { RefObject, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { GridPageQuery } from '/@/renderer/components/item-list/helpers/use-infinite-grid';
import {
    ALBUM_PAGE_SIZE,
    ALBUM_SORTS,
    albumPageQuery,
    albumQueries,
    AlbumSortKey,
} from '/@/renderer/features/albums/api/album-api';
import { WalnutAlbumTile } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { WalnutGrid } from '/@/renderer/features/shared/components/walnut/walnut-grid';
import { sortAlbumList } from '/@/shared/api/utils';
import { Album, AlbumListQuery } from '/@/shared/types/domain-types';

interface WalnutAlbumGridProps {
    fetchAll?: boolean;
    filters: Partial<AlbumListQuery>;
    scrollRef: RefObject<HTMLDivElement | null>;
    serverId: string;
    sort: AlbumSortKey;
}

// Paged album grid; key it on every input so a new filter or sort starts from page one
export const WalnutAlbumGrid = ({
    fetchAll,
    filters,
    scrollRef,
    serverId,
    sort,
}: WalnutAlbumGridProps) => {
    const { t } = useTranslation();
    const random = sort === 'random';
    const local = fetchAll && !random;
    const { sortBy, sortOrder } = ALBUM_SORTS[sort];

    const pageQuery = useCallback<GridPageQuery<Album>>(
        (page) => {
            const query = albumPageQuery(local ? 'title' : sort, page, filters);
            return {
                ...albumQueries.list({
                    query: local ? { ...query, limit: undefined } : query,
                    serverId,
                }),
                ...(random && { refetchOnWindowFocus: false, staleTime: Infinity }),
                ...(local &&
                    sort !== 'title' && {
                        select: (data) => ({
                            ...data,
                            items: sortAlbumList(data.items, sortBy, sortOrder),
                        }),
                    }),
            };
        },
        [filters, local, random, serverId, sort, sortBy, sortOrder],
    );

    return (
        <WalnutGrid<Album>
            empty={t(
                filters.favorite && !filters.searchTerm
                    ? 'page.favorites.emptyAlbums'
                    : 'page.albumList.empty',
            )}
            identity={serverId + ':' + sort}
            pageQuery={pageQuery}
            pageSize={ALBUM_PAGE_SIZE}
            random={random}
            render={(album, isNext) => <WalnutAlbumTile album={album} animate loadAhead={isNext} />}
            scrollRef={scrollRef}
            single={local || random}
        />
    );
};
