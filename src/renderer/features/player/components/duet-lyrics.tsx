import { openModal } from '@mantine/modals';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import formatDuration from 'format-duration';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import styles from './duet-lyrics.module.css';

import {
    computeSelectedFromResult,
    getDisplayOffset,
    lyricsQueries,
} from '/@/renderer/features/lyrics/api/lyrics-api';
import {
    getCurrentLyricIndex,
    normalizeLyrics,
} from '/@/renderer/features/lyrics/api/lyrics-utils';
import { openLyricsSettingsModal } from '/@/renderer/features/lyrics/utils/open-lyrics-settings-modal';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import {
    useIsRadioActive,
    useRadioPlayer,
} from '/@/renderer/features/radio/hooks/use-radio-player';
import { AppRoute } from '/@/renderer/router/routes';
import {
    useLyricsSettings,
    usePlayerSong,
    usePlayerSongProperties,
    usePlayerTimestamp,
} from '/@/renderer/store';
import { subscribePlayerProgress, useTimestampStoreBase } from '/@/renderer/store/timestamp.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Group } from '/@/shared/components/group/group';
import { SynchronizedLyrics } from '/@/shared/types/domain-types';

type CurrentLyrics =
    { lines: SynchronizedLyrics; offsetMs: number; synced: true } | { synced: false; text: string };

// Resolves the selected lyrics for the current song, debouncing song changes by
// 500ms (like the full lyrics view) so rapid skipping does not spam providers.
const useCurrentLyrics = (): CurrentLyrics | null => {
    const currentSong = usePlayerSong();
    const isRadioActive = useIsRadioActive();
    const { delayMs, preferLocalLyrics } = useLyricsSettings();
    const [pendingSongId, setPendingSongId] = useState(currentSong?.id);

    useEffect(() => {
        if (currentSong?.id === pendingSongId) return;
        const timeout = setTimeout(() => setPendingSongId(currentSong?.id), 500);
        return () => clearTimeout(timeout);
    }, [currentSong?.id, pendingSongId]);

    const { data } = useQuery(
        lyricsQueries.songLyrics(
            {
                options: {
                    enabled:
                        !isRadioActive && !!currentSong?.id && pendingSongId === currentSong.id,
                },
                query: { songId: currentSong?.id || '' },
                serverId: currentSong?._serverId || '',
            },
            currentSong,
        ),
    );

    return useMemo(() => {
        if (!data || isRadioActive) return null;

        const index = data.selectedStructuredIndex;
        const { selected, selectedSynced } = computeSelectedFromResult(
            data,
            preferLocalLyrics,
            index,
        );
        if (!selected || !('lyrics' in selected) || !selected.lyrics) return null;

        if (selectedSynced && Array.isArray(selected.lyrics)) {
            const lines = normalizeLyrics(selected.lyrics);
            if (!lines.length) return null;
            return {
                lines,
                offsetMs: getDisplayOffset(
                    selected,
                    data.selectedOffsetMs,
                    index,
                    data.local,
                    delayMs,
                ),
                synced: true,
            };
        }

        if (typeof selected.lyrics === 'string' && selected.lyrics.trim()) {
            return { synced: false, text: selected.lyrics };
        }

        return null;
    }, [data, delayMs, isRadioActive, preferLocalLyrics]);
};

// Tracks the active synced line without re-rendering on every progress tick.
const useActiveLyricIndex = (lines: SynchronizedLyrics, offsetMs: number) => {
    const [index, setIndex] = useState(-1);
    const indexRef = useRef(index);

    useEffect(() => {
        const update = (timestamp: number) => {
            const next = getCurrentLyricIndex(lines, timestamp * 1000 + offsetMs);
            if (next === indexRef.current) return;
            indexRef.current = next;
            setIndex(next);
        };

        update(useTimestampStoreBase.getState().timestamp);
        return subscribePlayerProgress(({ timestamp }) => update(timestamp));
    }, [lines, offsetMs]);

    return index;
};

export const DuetLyrics = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { album, albumId, id } = usePlayerSongProperties(['album', 'albumId', 'id']);
    const isRadioActive = useIsRadioActive();
    const { stationName } = useRadioPlayer();
    const lyrics = useCurrentLyrics();

    // NowPlaying already shows the live artist/title, so keep this side quiet.
    if (isRadioActive) {
        return (
            <div className={styles.duet}>
                <b className={styles.current}>{stationName || '-'}</b>
                <small className={styles.next}>{t('player.liveRadio')}</small>
            </div>
        );
    }

    const action = lyrics
        ? openLyricsSheet
        : albumId
          ? () => navigate(generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId }))
          : undefined;

    const content = lyrics?.synced ? (
        <SyncedDuet
            album={album}
            key={`${id}-${lyrics.lines.length}`}
            lines={lyrics.lines}
            offsetMs={lyrics.offsetMs}
        />
    ) : (
        <>
            <small className={styles.album}>{album || ''}</small>
            <DuetTimeReadout />
        </>
    );

    if (!action) return <div className={styles.duet}>{content}</div>;

    return (
        <button
            className={clsx(styles.duet, styles.clickable)}
            onClick={(e) => {
                e.stopPropagation();
                action();
            }}
            type="button"
        >
            {content}
        </button>
    );
};

const SyncedDuet = ({
    album,
    lines,
    offsetMs,
}: {
    album?: null | string;
    lines: SynchronizedLyrics;
    offsetMs: number;
}) => {
    const index = useActiveLyricIndex(lines, offsetMs);
    const current = index >= 0 && index < lines.length ? lines[index] : undefined;
    const next = lines.slice(index + 1).find((line) => line.text.trim());

    return (
        <>
            {current ? (
                <b className={styles.current} key={index}>
                    {current.text.trim() || '♪'}
                </b>
            ) : (
                <small className={styles.album}>{album || ''}</small>
            )}
            <small className={styles.next}>{next?.text ?? ''}</small>
        </>
    );
};

// Isolated so the 500ms timestamp poll only re-renders this line.
const DuetTimeReadout = () => {
    const { duration } = usePlayerSongProperties(['duration']);
    const currentTime = usePlayerTimestamp();

    return (
        <small className={styles.time}>
            {formatDuration(currentTime * 1000)} / {formatDuration(duration || 0)}
        </small>
    );
};

const LyricsSheetTitle = () => {
    const { t } = useTranslation();

    return (
        <Group gap="xs" wrap="nowrap">
            <span>{t('player.lyrics')}</span>
            <ActionIcon
                aria-label={t('common.setting', { count: 2 })}
                icon="settings2"
                onClick={() => openLyricsSettingsModal()}
                size="sm"
                tooltip={{ label: t('common.setting', { count: 2 }), openDelay: 0 }}
                variant="subtle"
            />
        </Group>
    );
};

const openLyricsSheet = () => {
    openModal({
        children: <LyricsSheet />,
        size: 'lg',
        title: <LyricsSheetTitle />,
    });
};

const LyricsSheet = () => {
    const { t } = useTranslation();
    const lyrics = useCurrentLyrics();

    if (!lyrics) {
        return <p className={styles.sheetEmpty}>{t('page.fullscreenPlayer.noLyrics')}</p>;
    }

    if (!lyrics.synced) {
        return (
            <div className={styles.sheet}>
                {lyrics.text.split('\n').map((line, i) => (
                    <p className={styles.entry} key={i}>
                        {line || ' '}
                    </p>
                ))}
            </div>
        );
    }

    return <SyncedSheet lines={lyrics.lines} offsetMs={lyrics.offsetMs} />;
};

const MANUAL_SCROLL_PAUSE_MS = 3000;

const SyncedSheet = ({ lines, offsetMs }: { lines: SynchronizedLyrics; offsetMs: number }) => {
    const { mediaSeekToTimestamp } = usePlayer();
    const index = useActiveLyricIndex(lines, offsetMs);
    const containerRef = useRef<HTMLDivElement>(null);
    const pausedUntilRef = useRef(0);

    useEffect(() => {
        if (Date.now() < pausedUntilRef.current) return;
        const el = containerRef.current?.children[Math.max(index, 0)];
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, [index]);

    const pauseAutoScroll = () => {
        pausedUntilRef.current = Date.now() + MANUAL_SCROLL_PAUSE_MS;
    };

    return (
        <div
            className={styles.sheet}
            onTouchMove={pauseAutoScroll}
            onWheel={pauseAutoScroll}
            ref={containerRef}
        >
            {lines.map((line, i) =>
                line.text.trim() ? (
                    <button
                        className={clsx(styles.entry, styles.line, i === index && styles.active)}
                        key={i}
                        // Inverse of the display offset so the clicked line becomes active.
                        onClick={() =>
                            mediaSeekToTimestamp(Math.max(0, (line.startMs - offsetMs) / 1000))
                        }
                        type="button"
                    >
                        {line.text}
                    </button>
                ) : (
                    <div aria-hidden="true" className={styles.entry} key={i}>
                        {'\u00a0'}
                    </div>
                ),
            )}
        </div>
    );
};
