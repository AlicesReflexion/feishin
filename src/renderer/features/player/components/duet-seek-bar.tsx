import clsx from 'clsx';
import formatDuration from 'format-duration';
import { useReducedMotion } from 'motion/react';
import { CSSProperties, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './playerbar.module.css';

import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { useIsRadioActive } from '/@/renderer/features/radio/hooks/use-radio-player';
import { usePlayerSongProperties, usePlayerStatus } from '/@/renderer/store';
import { subscribePlayerProgress, useTimestampStoreBase } from '/@/renderer/store/timestamp.store';
import { Slider } from '/@/shared/components/slider/slider';
import { PlaybackSelectors } from '/@/shared/constants/playback-selectors';
import { PlayerStatus } from '/@/shared/types/types';

const SEEK_RESOLVE_MS = 1000;

// Subscribes directly to timestamp updates so only this bar re-renders on progress
// and glides smoothly between ticks at the backend's actual update cadence.
export const DuetSeekBar = () => {
    const { t } = useTranslation();
    const { duration, id } = usePlayerSongProperties(['duration', 'id']);
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING;
    const reduceMotion = useReducedMotion();
    const isRadioActive = useIsRadioActive();
    const { mediaSeekToTimestamp } = usePlayer();
    const [isSeeking, setIsSeeking] = useState(false);
    const [seekValue, setSeekValue] = useState(0);
    const [{ currentTime, durationMs, targetTime }, setProgress] = useState(() => {
        const initial = useTimestampStoreBase.getState().timestamp;
        return { currentTime: initial, durationMs: 0, targetTime: initial };
    });
    const releasedRef = useRef(false);
    const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

    const clearResolve = () => {
        releasedRef.current = false;
        clearTimeout(timeoutRef.current);
    };

    useEffect(() => {
        let prevTime = useTimestampStoreBase.getState().timestamp;
        let prevAt = performance.now();

        setProgress({ currentTime: prevTime, durationMs: 0, targetTime: prevTime });

        return subscribePlayerProgress(({ timestamp }) => {
            const now = performance.now();
            const delta = timestamp - prevTime;
            const wallDelta = now - prevAt;

            // Coalesce high-frequency web-player transition ticks (~10ms) to avoid render churn
            if (delta > 0 && delta <= 0.5 && wallDelta < 120) return;

            prevTime = timestamp;
            prevAt = now;
            const isContinuous = delta > 0 && delta <= 2.5 && wallDelta <= 1500;
            setProgress({
                currentTime: timestamp,
                durationMs: isContinuous ? Math.round(wallDelta) : 0,
                targetTime: isContinuous ? timestamp + delta : timestamp,
            });
        });
    }, [id, isPlaying]);

    // Same guard as PlayerbarSeekSlider: hold the dragged value until playback
    // catches up after release, so the thumb never snaps back. The timeout covers
    // seeks that never move the timestamp (e.g. while paused).
    useEffect(() => {
        if (!isSeeking || !releasedRef.current) return;
        if (Math.abs(currentTime - seekValue) < 0.5) setIsSeeking(false);
    }, [currentTime, isSeeking, seekValue]);

    useEffect(() => {
        setIsSeeking(false);
        return () => clearTimeout(timeoutRef.current);
    }, [id]);

    const max = duration ? duration / 1000 : 0;

    if (isRadioActive || !id) return null;

    // Exactly one elapsed/total element on desktop for browser extensions.
    const selectors = (
        <>
            <span className={clsx(styles.srOnly, PlaybackSelectors.elapsedTime)}>
                {formatDuration(currentTime * 1000)}
            </span>
            <span className={clsx(styles.srOnly, PlaybackSelectors.totalDuration)}>
                {formatDuration(duration || 0)}
            </span>
        </>
    );

    if (!max) return selectors;

    const animate = !reduceMotion && isPlaying && !isSeeking && durationMs > 0;

    return (
        <div
            className={styles.seek}
            data-smooth={animate ? 'true' : undefined}
            onClick={(e) => e.stopPropagation()}
            style={
                animate ? ({ '--seek-duration': `${durationMs}ms` } as CSSProperties) : undefined
            }
        >
            {selectors}
            <Slider
                classNames={{
                    bar: styles.seekBar,
                    label: styles.seekLabel,
                    root: styles.seekRoot,
                    thumb: styles.seekThumb,
                    track: styles.seekTrack,
                }}
                label={(value) => formatDuration((isSeeking ? value : currentTime) * 1000)}
                max={max}
                min={0}
                onChange={(value) => {
                    clearResolve();
                    setIsSeeking(true);
                    setSeekValue(value);
                }}
                onChangeEnd={(value) => {
                    setSeekValue(value);
                    mediaSeekToTimestamp(value);
                    clearResolve();
                    releasedRef.current = true;
                    timeoutRef.current = setTimeout(() => setIsSeeking(false), SEEK_RESOLVE_MS);
                }}
                size={4}
                step={1}
                thumbLabel={t('player.seek')}
                value={isSeeking ? seekValue : Math.min(animate ? targetTime : currentTime, max)}
            />
        </div>
    );
};
