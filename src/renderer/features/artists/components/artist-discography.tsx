import sumBy from 'lodash/sumBy';
import { RefObject, useDeferredValue, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './artist-discography.module.css';

import {
    ArtistRecord,
    ArtistRecordLine,
} from '/@/renderer/features/artists/components/artist-record';
import {
    groupRecords,
    isEp,
    matchesRecord,
    oldestFirst,
    RecordGroup,
} from '/@/renderer/features/artists/utils/discography';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useHotkeys } from '/@/renderer/hooks/use-hotkeys';
import { usePlayerSong, useSettingsStore } from '/@/renderer/store';
import { Icon } from '/@/shared/components/icon/icon';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { useLocalStorage } from '/@/shared/hooks/use-local-storage';
import { Album } from '/@/shared/types/domain-types';

// As many as browsers request from one server at once
const EAGER_RECORDS = 6;

interface ArtistDiscographyProps {
    // Records by others that this artist plays on
    appearsOn: Album[];
    // Newest first
    records: Album[];
    scrollRef: RefObject<HTMLElement | null>;
}

const RecordLines = ({ records }: { records: Album[] }) => (
    <div className={styles.lines}>
        {records.map((album) => (
            <ArtistRecordLine album={album} key={album.id} />
        ))}
    </div>
);

export const ArtistDiscography = ({ appearsOn, records, scrollRef }: ArtistDiscographyProps) => {
    const { t } = useTranslation();
    const currentSong = usePlayerSong();
    const [searchInput, setSearchInput] = useState('');
    // Typing never waits for the records
    const search = useDeferredValue(searchInput);
    const [fromOldest, setFromOldest] = useLocalStorage({
        defaultValue: false,
        getInitialValueInEffect: false,
        key: 'artist-records-oldest-first',
    });
    const inputRef = useRef<HTMLInputElement>(null);
    const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
    const localSearch = useSettingsStore((state) => state.hotkeys.bindings.localSearch.hotkey);

    useHotkeys([
        [
            localSearch,
            () => {
                inputRef.current?.focus();
                inputRef.current?.select();
            },
        ],
    ]);

    const groups: { group: 'appearsOn' | RecordGroup; records: Album[] }[] = useMemo(
        () => [
            ...groupRecords(records),
            ...(appearsOn.length ? [{ group: 'appearsOn' as const, records: appearsOn }] : []),
        ],
        [appearsOn, records],
    );

    if (!groups.length) {
        return <p className={walnut.empty}>{t('page.albumArtistDetail.noAlbums')}</p>;
    }

    const labels = {
        albums: groups[0].records.some(isEp)
            ? t('page.albumArtistDetail.albumsAndEps')
            : t('entity.album', { count: 2 }),
        appearsOn: t('page.albumArtistDetail.appearsOn'),
        compilations: t('page.sidebar.compilations'),
        demos: t('page.albumArtistDetail.demosAndRemixes'),
        live: t('releaseType.secondary.live'),
        singles: t('page.albumArtistDetail.singles'),
    };

    const [main, ...others] = groups.map(({ group, records }) => {
        const found = search ? records.filter((album) => matchesRecord(album, search)) : records;
        return { group, shown: fromOldest ? oldestFirst(found) : found };
    });
    const sections = others.filter(({ shown }) => shown.length > 0);
    const matches = sumBy([main, ...sections], ({ shown }) => shown.length);

    const jumpTo = (group: string) => {
        const section = sectionRefs.current[group];
        section?.scrollIntoView();
        // So the next Tab continues from there
        section?.focus({ preventScroll: true });
    };

    return (
        <>
            <div className={styles.bar}>
                <h2 className={styles.heading}>
                    {labels[main.group]}
                    <span className={styles.count}>{main.shown.length}</span>
                </h2>
                <nav className={styles.jumps}>
                    {sections.map(({ group, shown }) => (
                        <button key={group} onClick={() => jumpTo(group)} type="button">
                            {labels[group]}
                            <span className={styles.count}>{shown.length}</span>
                        </button>
                    ))}
                </nav>
                <button
                    className={walnut.sort}
                    onClick={() => setFromOldest(!fromOldest)}
                    type="button"
                >
                    {t(
                        fromOldest
                            ? 'page.albumArtistDetail.oldestFirst'
                            : 'page.albumArtistDetail.newestFirst',
                    )}
                </button>
                <TextInput
                    aria-label={t('page.albumArtistDetail.findRecord')}
                    classNames={{ input: styles.find }}
                    leftSection={<Icon icon="search" />}
                    onChange={(event) => setSearchInput(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') setSearchInput('');
                    }}
                    placeholder={t('page.albumArtistDetail.findRecord')}
                    ref={inputRef}
                    value={searchInput}
                    width={230}
                />
            </div>
            {/* Records by others don't list their tracks, most aren't this artist's */}
            {main.group === 'appearsOn' ? (
                <RecordLines records={main.shown} />
            ) : (
                <div
                    className={styles.records}
                    data-single={groups[0].records.length === 1 || undefined}
                >
                    {main.shown.map((album, index) => (
                        <ArtistRecord
                            album={album}
                            currentSongId={
                                currentSong?.albumId === album.id &&
                                currentSong._serverId === album._serverId
                                    ? currentSong.id
                                    : undefined
                            }
                            eager={!search && index < EAGER_RECORDS}
                            key={album.id}
                            scrollRef={scrollRef}
                        />
                    ))}
                </div>
            )}
            {sections.map(({ group, shown }) => (
                <section
                    aria-label={labels[group]}
                    className={styles.section}
                    key={group}
                    ref={(section) => {
                        sectionRefs.current[group] = section;
                    }}
                    tabIndex={-1}
                >
                    <h2 className={styles.heading}>
                        {labels[group]}
                        <span className={styles.count}>{shown.length}</span>
                    </h2>
                    <RecordLines records={shown} />
                </section>
            ))}
            {/* Always there, so screen readers announce what a search finds */}
            <p aria-live="polite" className={matches ? styles.matches : walnut.empty}>
                {matches
                    ? search && t('page.albumArtistDetail.recordsFound', { count: matches })
                    : t('page.albumArtistDetail.noMatches')}
            </p>
        </>
    );
};
