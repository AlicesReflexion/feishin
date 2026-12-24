import { Dispatch, SetStateAction } from 'react';

import i18n from '/@/i18n/i18n';
import { useSortByFilter } from '/@/renderer/features/shared/hooks/use-sort-by-filter';
import { Button } from '/@/shared/components/button/button';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import {
    AlbumArtistListSort,
    AlbumListSort,
    ArtistListSort,
    GenreListSort,
    LibraryItem,
    PlaylistListSort,
    RadioListSort,
    SongListSort,
    SortOrder,
} from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

interface ListSortByDropdownProps {
    defaultSortByValue: string;
    disabled?: boolean;
    includeId?: boolean;
    itemType: LibraryItem;
    listKey: ItemListKey;
    onChange?: (value: string) => void;
    target?: React.ReactNode;
}

type SortFilter = { defaultOrder: SortOrder; name: string; value: string };

export const ListSortByDropdown = ({
    defaultSortByValue,
    disabled,
    itemType,
    listKey,
    onChange,
    target,
}: ListSortByDropdownProps) => {
    const { setSortBy, sortBy } = useSortByFilter(defaultSortByValue, listKey);

    const sortByLabel =
        (itemType && FILTERS[itemType]?.find((f) => f.value === sortBy)?.name) || '—';

    const handleSortByChange = (sortBy: string) => {
        setSortBy(sortBy);
        onChange?.(sortBy);
    };

    return (
        <DropdownMenu disabled={disabled} position="bottom-start">
            <DropdownMenu.Target>
                {target ? (
                    target
                ) : (
                    <Button disabled={disabled} variant="subtle">
                        {sortByLabel}
                    </Button>
                )}
            </DropdownMenu.Target>
            <DropdownMenu.Dropdown>
                {FILTERS[itemType]?.map((f) => (
                    <DropdownMenu.Item
                        isSelected={f.value === sortBy}
                        key={`filter-${f.name}`}
                        onClick={() => handleSortByChange(f.value)}
                        value={f.value}
                    >
                        {f.name}
                    </DropdownMenu.Item>
                ))}
            </DropdownMenu.Dropdown>
        </DropdownMenu>
    );
};

interface ListSortByDropdownControlledProps {
    disabled?: boolean;
    filters?: SortFilter[];
    itemType: LibraryItem;
    setSortBy: Dispatch<SetStateAction<string>>;
    sortBy: string;
    target?: React.ReactNode;
}

export const ListSortByDropdownControlled = ({
    disabled,
    filters,
    itemType,
    setSortBy,
    sortBy,
    target,
}: ListSortByDropdownControlledProps) => {
    const availableFilters = filters || (itemType && FILTERS[itemType]) || [];

    const sortByLabel = availableFilters.find((f) => f.value === sortBy)?.name || '—';

    const handleSortByChange = (sortBy: string) => {
        setSortBy(sortBy);
    };

    return (
        <DropdownMenu disabled={disabled} position="bottom-start">
            <DropdownMenu.Target>
                {target ? (
                    target
                ) : (
                    <Button disabled={disabled} variant="subtle">
                        {sortByLabel}
                    </Button>
                )}
            </DropdownMenu.Target>
            <DropdownMenu.Dropdown>
                {availableFilters.map((f) => (
                    <DropdownMenu.Item
                        isSelected={f.value === sortBy}
                        key={`filter-${f.name}`}
                        onClick={() => handleSortByChange(f.value)}
                        value={f.value}
                    >
                        {f.name}
                    </DropdownMenu.Item>
                ))}
            </DropdownMenu.Dropdown>
        </DropdownMenu>
    );
};

export const CLIENT_SIDE_SONG_FILTERS = [
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.id'),
        value: SongListSort.ID,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.album'),
        value: SongListSort.ALBUM,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.albumArtist'),
        value: SongListSort.ALBUM_ARTIST,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.artist'),
        value: SongListSort.ARTIST,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.bpm'),
        value: SongListSort.BPM,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('common.channel', { count: 2 }),
        value: SongListSort.CHANNELS,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.comment'),
        value: SongListSort.COMMENT,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.duration'),
        value: SongListSort.DURATION,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.isFavorited'),
        value: SongListSort.FAVORITED,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.genre'),
        value: SongListSort.GENRE,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.name'),
        value: SongListSort.NAME,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.random'),
        value: SongListSort.RANDOM,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.sortName'),
        value: SongListSort.SORT_NAME,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.playCount'),
        value: SongListSort.PLAY_COUNT,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.rating'),
        value: SongListSort.RATING,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.recentlyAdded'),
        value: SongListSort.RECENTLY_ADDED,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.recentlyPlayed'),
        value: SongListSort.RECENTLY_PLAYED,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.releaseYear'),
        value: SongListSort.RELEASE_YEAR,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.year'),
        value: SongListSort.YEAR,
    },
];

export const CLIENT_SIDE_ALBUM_FILTERS = [
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.albumArtist'),
        value: AlbumListSort.ALBUM_ARTIST,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.id'),
        value: AlbumListSort.ID,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.duration'),
        value: AlbumListSort.DURATION,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.favorited'),
        value: AlbumListSort.FAVORITED,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.name'),
        value: AlbumListSort.NAME,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.sortName'),
        value: AlbumListSort.SORT_NAME,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.playCount'),
        value: AlbumListSort.PLAY_COUNT,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.random'),
        value: AlbumListSort.RANDOM,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.rating'),
        value: AlbumListSort.RATING,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.recentlyAdded'),
        value: AlbumListSort.RECENTLY_ADDED,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.recentlyPlayed'),
        value: AlbumListSort.RECENTLY_PLAYED,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.releaseDate'),
        value: AlbumListSort.RELEASE_DATE,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.releaseYear'),
        value: AlbumListSort.YEAR,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.songCount'),
        value: AlbumListSort.SONG_COUNT,
    },
];

const ALBUM_LIST_FILTERS: SortFilter[] = [
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.albumArtist'),
        value: AlbumListSort.ALBUM_ARTIST,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.id'),
        value: AlbumListSort.ID,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.mostPlayed'),
        value: AlbumListSort.PLAY_COUNT,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.name'),
        value: AlbumListSort.NAME,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.random'),
        value: AlbumListSort.RANDOM,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.recentlyAdded'),
        value: AlbumListSort.RECENTLY_ADDED,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.recentlyPlayed'),
        value: AlbumListSort.RECENTLY_PLAYED,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.favorited'),
        value: AlbumListSort.FAVORITED,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.releaseYear'),
        value: AlbumListSort.YEAR,
    },
];

const SONG_LIST_FILTERS: SortFilter[] = [
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.name'),
        value: SongListSort.NAME,
    },
];

const FOLDER_LIST_FILTERS: SortFilter[] = [
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.id'),
        value: SongListSort.ID,
    },
    ...SONG_LIST_FILTERS,
];

const PLAYLIST_SONG_LIST_FILTERS: SortFilter[] = CLIENT_SIDE_SONG_FILTERS;

const ALBUM_ARTIST_LIST_FILTERS: SortFilter[] = [
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.albumCount'),
        value: AlbumArtistListSort.ALBUM_COUNT,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.isFavorited'),
        value: AlbumArtistListSort.FAVORITED,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.name'),
        value: AlbumArtistListSort.NAME,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.rating'),
        value: AlbumArtistListSort.RATING,
    },
];

const ARTIST_LIST_FILTERS: SortFilter[] = [
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.albumCount'),
        value: ArtistListSort.ALBUM_COUNT,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.isFavorited'),
        value: ArtistListSort.FAVORITED,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.name'),
        value: ArtistListSort.NAME,
    },
    {
        defaultOrder: SortOrder.DESC,
        name: i18n.t('filter.rating'),
        value: ArtistListSort.RATING,
    },
];

const GENRE_LIST_FILTERS: SortFilter[] = [
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.albumCount'),
        value: GenreListSort.ALBUM_COUNT,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.name'),
        value: GenreListSort.NAME,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.songCount'),
        value: GenreListSort.SONG_COUNT,
    },
];

const PLAYLIST_LIST_FILTERS: SortFilter[] = [
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.name'),
        value: PlaylistListSort.NAME,
    },
];

const RADIO_LIST_FILTERS: SortFilter[] = [
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.id'),
        value: RadioListSort.ID,
    },
    {
        defaultOrder: SortOrder.ASC,
        name: i18n.t('filter.name'),
        value: RadioListSort.NAME,
    },
];

const FILTERS: Partial<Record<LibraryItem, SortFilter[]>> = {
    [LibraryItem.ALBUM]: ALBUM_LIST_FILTERS,
    [LibraryItem.ALBUM_ARTIST]: ALBUM_ARTIST_LIST_FILTERS,
    [LibraryItem.ARTIST]: ARTIST_LIST_FILTERS,
    [LibraryItem.FOLDER]: FOLDER_LIST_FILTERS,
    [LibraryItem.GENRE]: GENRE_LIST_FILTERS,
    [LibraryItem.PLAYLIST]: PLAYLIST_LIST_FILTERS,
    [LibraryItem.PLAYLIST_SONG]: PLAYLIST_SONG_LIST_FILTERS,
    [LibraryItem.RADIO_STATION]: RADIO_LIST_FILTERS,
    [LibraryItem.SONG]: SONG_LIST_FILTERS,
};
