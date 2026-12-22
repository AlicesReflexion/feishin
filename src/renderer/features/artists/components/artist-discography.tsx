import debounce from 'lodash/debounce';
import sumBy from 'lodash/sumBy';
import union from 'lodash/union';
import { RefObject, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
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
// Start loading track names this far before a record scrolls into view
const TRACKS_MARGIN = '0px 0px 600px';
// Once scrolling or typing settles, so what it only passes by is skipped
const TRACKS_DELAY_MS = 150;

interface ArtistDiscographyProps {
    // Records by others that this artist plays on
    appearsOn: Album[];
    // Newest first
    records: Album[];
    scrollRef: RefObject<HTMLElement | null>;
}

interface RecordsProps {
    records: Album[];
    scrollRef: RefObject<HTMLElement | null>;
    searching: boolean;
    single: boolean;
}

const Records = ({ records, scrollRef, searching, single }: RecordsProps) => {
    const currentSong = usePlayerSong();
    const ref = useRef<HTMLDivElement>(null);
    const [reached, setReached] = useState<string[]>([]);

    useEffect(() => {
        const near = new Set<string>();
        const settle = debounce(() => {
            setReached((prev) => {
                const next = union(prev, [...near]);
                return next.length === prev.length ? prev : next;
            });
        }, TRACKS_DELAY_MS);
        const ids = new Map(Array.from(ref.current!.children, (el, i) => [el, records[i].id]));
        const observer = new IntersectionObserver(
            (entries) => {
                for (const { isIntersecting, target } of entries) {
                    if (isIntersecting) near.add(ids.get(target)!);
                    else near.delete(ids.get(target)!);
                }
                // Not for those leaving, or steady scrolling would never load ahead
                if (entries.some(({ isIntersecting }) => isIntersecting)) settle();
            },
            // Both, as the element that scrolls sits inside the scroll area
            {
                root: scrollRef.current,
                rootMargin: TRACKS_MARGIN,
                scrollMargin: TRACKS_MARGIN,
            } as IntersectionObserverInit,
        );
        ids.forEach((_, el) => observer.observe(el));
        return () => {
            settle.cancel();
            observer.disconnect();
        };
    }, [records, scrollRef]);

    return (
        <div className={styles.records} data-single={single || undefined} ref={ref}>
            {records.map((album, index) => {
                const eager = !searching && index < EAGER_RECORDS;
                return (
                    <ArtistRecord
                        album={album}
                        currentSongId={
                            currentSong?.albumId === album.id &&
                            currentSong._serverId === album._serverId
                                ? currentSong.id
                                : undefined
                        }
                        eager={eager}
                        key={album.id}
                        loadTracks={eager || reached.includes(album.id)}
                    />
                );
            })}
        </div>
    );
};

const RecordLines = ({ records }: { records: Album[] }) => (
    <div className={styles.lines}>
        {records.map((album) => (
            <ArtistRecordLine album={album} key={album.id} />
        ))}
    </div>
);

export const ArtistDiscography = ({ appearsOn, records, scrollRef }: ArtistDiscographyProps) => {
    const { t } = useTranslation();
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

    const shownGroups = useMemo(
        () =>
            groups.map(({ group, records }) => {
                const found = search
                    ? records.filter((album) => matchesRecord(album, search))
                    : records;
                return { group, shown: fromOldest ? oldestFirst(found) : found };
            }),
        [fromOldest, groups, search],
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

    const [main, ...others] = shownGroups;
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
                <Records
                    records={main.shown}
                    scrollRef={scrollRef}
                    searching={!!search}
                    single={groups[0].records.length === 1}
                />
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
