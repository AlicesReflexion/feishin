import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './artist-discography.module.css';

import {
    ArtistRecord,
    ArtistRecordLine,
} from '/@/renderer/features/artists/components/artist-record';
import { groupRecords, isEp, RecordGroup } from '/@/renderer/features/artists/utils/discography';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { usePlayerSong } from '/@/renderer/store';
import { Album } from '/@/shared/types/domain-types';

// As many as browsers request from one server at once
const EAGER_RECORDS = 6;

interface ArtistDiscographyProps {
    // Records by others that this artist plays on
    appearsOn: Album[];
    // Newest first
    records: Album[];
}

const Records = ({ records }: { records: Album[] }) => {
    const currentSong = usePlayerSong();

    return (
        <div className={styles.records}>
            {records.map((album, index) => (
                <ArtistRecord
                    album={album}
                    currentSongId={
                        currentSong?.albumId === album.id &&
                        currentSong._serverId === album._serverId
                            ? currentSong.id
                            : undefined
                    }
                    eager={index < EAGER_RECORDS}
                    key={album.id}
                />
            ))}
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

export const ArtistDiscography = ({ appearsOn, records }: ArtistDiscographyProps) => {
    const { t } = useTranslation();
    const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
    const groups = useMemo(() => {
        const all: { group: 'appearsOn' | RecordGroup; records: Album[] }[] = groupRecords(records);
        if (appearsOn.length) all.push({ group: 'appearsOn', records: appearsOn });
        return all;
    }, [appearsOn, records]);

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
            </div>
            {main.group === 'appearsOn' ? (
                <RecordLines records={main.records} />
            ) : (
                <Records records={main.records} />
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
