import { openModal } from '@mantine/modals';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import formatDuration from 'format-duration';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import styles from './duet-lyrics.module.css';

import {
    computeSelectedFromResult,
    getDisplayOffset,
    lyricsQueries,
} from '/@/renderer/features/lyrics/api/lyrics-api';
import { normalizeLyrics } from '/@/renderer/features/lyrics/api/lyrics-utils';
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
            const lines = normalizeLyrics(selected.lyrics).sort((a, b) => a.startMs - b.startMs);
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

// Zero-allocation lookup for pre-normalized lines: O(1) during forward playback, O(log n) on seek.
const findActiveLyricIndex = (lines: SynchronizedLyrics, timeMs: number, hint: number): number => {
    const len = lines.length;
    if (!len || timeMs < lines[0].startMs) return -1;

    if (hint >= 0 && hint < len && lines[hint].startMs <= timeMs) {
        if (hint + 1 >= len || timeMs < lines[hint + 1].startMs) return hint;
        if (hint + 2 >= len || timeMs < lines[hint + 2].startMs) return hint + 1;
    }

    let lo = 0;
    let hi = len - 1;
    let match = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        if (lines[mid].startMs <= timeMs) {
            match = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return match;
};

// Tracks the active synced line without re-rendering on every progress tick.
const useActiveLyricIndex = (lines: SynchronizedLyrics, offsetMs: number) => {
    const [state, setState] = useState({ direction: 1, index: -1 });
    const indexRef = useRef(-1);

    useEffect(() => {
        const update = (timestamp: number) => {
            const next = findActiveLyricIndex(lines, timestamp * 1000 + offsetMs, indexRef.current);
            if (next === indexRef.current) return;
            const direction = next >= indexRef.current ? 1 : -1;
            indexRef.current = next;
            setState({ direction, index: next });
        };

        update(useTimestampStoreBase.getState().timestamp);
        return subscribePlayerProgress(({ timestamp }) => update(timestamp));
    }, [lines, offsetMs]);

    return state;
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
            aria-label={lyrics ? t('player.lyrics') : album || t('entity.album', { count: 1 })}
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

// Snappy exponential out curve, matching the fullscreen synchronized lyrics view.
const LYRIC_EASE = [0.16, 1, 0.3, 1] as const;

const LINE_VARIANTS = {
    bottom: { opacity: 1, scale: 0.8, y: 33 },
    exit: (direction: number) => ({
        opacity: 0,
        scale: direction >= 0 ? 1.02 : 0.76,
        y: direction >= 0 ? -22 : 56,
    }),
    topActive: { opacity: 1, scale: 1, y: 4 },
    topMuted: { opacity: 1, scale: 0.8, y: 4 },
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
    const { direction, index } = useActiveLyricIndex(lines, offsetMs);
    const reduceMotion = useReducedMotion();
    const current = index >= 0 && index < lines.length ? lines[index] : undefined;
    let nextIndex = -1;
    for (let i = index + 1; i < lines.length; i += 1) {
        if (lines[i].text.trim()) {
            nextIndex = i;
            break;
        }
    }

    const entries: {
        active: boolean;
        instrumental?: boolean;
        key: number | string;
        target: 'bottom' | 'topActive' | 'topMuted';
        text: string;
    }[] = [];

    if (current) {
        const trimmed = current.text.trim();
        entries.push({
            active: true,
            instrumental: !trimmed,
            key: index,
            target: 'topActive',
            text: trimmed || '♪',
        });
    } else if (album) {
        entries.push({ active: false, key: 'album', target: 'topMuted', text: album });
    }

    if (nextIndex !== -1) {
        entries.push({
            active: false,
            key: nextIndex,
            target: 'bottom',
            text: lines[nextIndex].text,
        });
    }

    const transition = reduceMotion ? { duration: 0 } : { duration: 0.46, ease: LYRIC_EASE };

    const getInitial = (entry: (typeof entries)[number]) => {
        if (entry.instrumental) return { opacity: 0, scale: 0.94, y: 4 };
        if (entry.target === 'bottom') {
            return direction >= 0
                ? { opacity: 0, scale: 0.76, y: 56 }
                : { opacity: 0, scale: 0.8, y: 33 };
        }
        return direction >= 0
            ? { opacity: 0, scale: 0.78, y: 56 }
            : { opacity: 0, scale: 1.02, y: -22 };
    };

    return (
        <span aria-hidden="true" className={styles.stage}>
            <AnimatePresence custom={direction} initial={false}>
                {entries.map((entry) => (
                    <motion.span
                        animate={entry.target}
                        className={clsx(styles.stageLine, entry.active && styles.stageActive)}
                        custom={direction}
                        exit="exit"
                        initial={getInitial(entry)}
                        key={entry.key}
                        transition={transition}
                        variants={LINE_VARIANTS}
                    >
                        {entry.text}
                    </motion.span>
                ))}
            </AnimatePresence>
        </span>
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
    const { index } = useActiveLyricIndex(lines, offsetMs);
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
