import clsx from 'clsx';
import formatDuration from 'format-duration';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './playerbar.module.css';

import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { useIsRadioActive } from '/@/renderer/features/radio/hooks/use-radio-player';
import { usePlayerSongProperties, usePlayerTimestamp } from '/@/renderer/store';
import { Slider } from '/@/shared/components/slider/slider';
import { PlaybackSelectors } from '/@/shared/constants/playback-selectors';

const SEEK_RESOLVE_MS = 1000;

// Owns the 500ms timestamp poll so only this component re-renders on progress.
export const DuetSeekBar = () => {
    const { t } = useTranslation();
    const { duration, id } = usePlayerSongProperties(['duration', 'id']);
    const isRadioActive = useIsRadioActive();
    const currentTime = usePlayerTimestamp();
    const { mediaSeekToTimestamp } = usePlayer();
    const [isSeeking, setIsSeeking] = useState(false);
    const [seekValue, setSeekValue] = useState(0);
    const releasedRef = useRef(false);
    const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

    const clearResolve = () => {
        releasedRef.current = false;
        clearTimeout(timeoutRef.current);
    };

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

    return (
        <div className={styles.seek} onClick={(e) => e.stopPropagation()}>
            {selectors}
            <Slider
                classNames={{
                    bar: styles.seekBar,
                    label: styles.seekLabel,
                    root: styles.seekRoot,
                    thumb: styles.seekThumb,
                    track: styles.seekTrack,
                }}
                label={(value) => formatDuration(value * 1000)}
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
                value={isSeeking ? seekValue : Math.min(currentTime, max)}
            />
        </div>
    );
};
