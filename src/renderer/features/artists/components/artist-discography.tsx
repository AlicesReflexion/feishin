import debounce from 'lodash/debounce';
import union from 'lodash/union';
import { RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './artist-discography.module.css';

import {
    ArtistRecord,
    ArtistRecordLine,
} from '/@/renderer/features/artists/components/artist-record';
import {
    groupRecords,
    isEp,
    oldestFirst,
    RecordGroup,
} from '/@/renderer/features/artists/utils/discography';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { usePlayerSong } from '/@/renderer/store';
import { useLocalStorage } from '/@/shared/hooks/use-local-storage';
import { Album } from '/@/shared/types/domain-types';

// As many as browsers request from one server at once
const EAGER_RECORDS = 6;
// Start loading track names this far before a record scrolls into view
const TRACKS_MARGIN = '0px 0px 600px';
// Once scrolling settles, so what it only passes by is skipped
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
    single: boolean;
}

const Records = ({ records, scrollRef, single }: RecordsProps) => {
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
                const eager = index < EAGER_RECORDS;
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
    const [fromOldest, setFromOldest] = useLocalStorage({
        defaultValue: false,
        getInitialValueInEffect: false,
        key: 'artist-records-oldest-first',
    });
    const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
    const groups = useMemo(() => {
        const all: { group: 'appearsOn' | RecordGroup; records: Album[] }[] = groupRecords(records);
        if (appearsOn.length) all.push({ group: 'appearsOn', records: appearsOn });
        return fromOldest
            ? all.map(({ group, records }) => ({ group, records: oldestFirst(records) }))
            : all;
    }, [appearsOn, fromOldest, records]);

    if (!groups.length) {
        return <p className={walnut.empty}>{t('page.albumArtistDetail.noAlbums')}</p>;
    }

    const [main, ...others] = groups;
    const labels = {
        albums: main.records.some(isEp)
            ? t('page.albumArtistDetail.albumsAndEps')
            : t('entity.album', { count: 2 }),
        appearsOn: t('page.albumArtistDetail.appearsOn'),
        compilations: t('page.sidebar.compilations'),
        demos: t('page.albumArtistDetail.demosAndRemixes'),
        live: t('releaseType.secondary.live'),
        singles: t('page.albumArtistDetail.singles'),
    };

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
                    <span className={styles.count}>{main.records.length}</span>
                </h2>
                <nav className={styles.jumps}>
                    {others.map(({ group, records }) => (
                        <button key={group} onClick={() => jumpTo(group)} type="button">
                            {labels[group]}
                            <span className={styles.count}>{records.length}</span>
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
            </div>
            {/* Records by others don't list their tracks, most aren't this artist's */}
            {main.group === 'appearsOn' ? (
                <RecordLines records={main.records} />
            ) : (
                <Records
                    records={main.records}
                    scrollRef={scrollRef}
                    single={main.records.length === 1}
                />
            )}
            {others.map(({ group, records }) => (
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
                        <span className={styles.count}>{records.length}</span>
                    </h2>
                    <RecordLines records={records} />
                </section>
            ))}
        </>
    );
};
