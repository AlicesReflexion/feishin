import clsx from 'clsx';
import { lazy, MouseEvent, Suspense, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import { PlayerbarSpectrum } from './playerbar-spectrum';
import spectrumStyles from './playerbar-spectrum.module.css';
import styles from './playerbar.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { DuetLyrics } from '/@/renderer/features/player/components/duet-lyrics';
import { DuetSeekBar } from '/@/renderer/features/player/components/duet-seek-bar';
import { PlayerbarUtilities } from '/@/renderer/features/player/components/playerbar-utilities';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import {
    useIsPlayingRadio,
    useIsRadioActive,
    useRadioControls,
    useRadioPlayer,
} from '/@/renderer/features/radio/hooks/use-radio-player';
import { useHotkeys } from '/@/renderer/hooks/use-hotkeys';
import { useIsMobile } from '/@/renderer/hooks/use-is-mobile';
import { AppRoute } from '/@/renderer/router/routes';
import {
    useFullScreenPlayerStore,
    useHotkeySettings,
    usePlayerbarOpenDrawer,
    usePlayerSong,
    usePlayerSongProperties,
    usePlayerStatus,
    useSetFullScreenPlayerStore,
} from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Icon } from '/@/shared/components/icon/icon';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { PlaybackSelectors } from '/@/shared/constants/playback-selectors';
import { LibraryItem } from '/@/shared/types/domain-types';
import { PlayerStatus } from '/@/shared/types/types';

const MobilePlayerbar = lazy(() =>
    import('./mobile-playerbar').then((module) => ({
        default: module.MobilePlayerbar,
    })),
);

export const Playerbar = () => {
    const playerbarOpenDrawer = usePlayerbarOpenDrawer();
    const { expanded: isFullScreenPlayerExpanded, visualizerExpanded } = useFullScreenPlayerStore();
    const setFullScreenPlayerStore = useSetFullScreenPlayerStore();
    const isMobile = useIsMobile();

    const mouseDownTarget = useRef<EventTarget | null>(null);

    const handleToggleFullScreenPlayer = (e?: KeyboardEvent | MouseEvent<HTMLDivElement>) => {
        e?.stopPropagation();
        if (e && e.target !== mouseDownTarget.current) return;
        setFullScreenPlayerStore({ expanded: !isFullScreenPlayerExpanded });
    };

    if (isMobile) {
        return (
            <Suspense fallback={<Spinner />}>
                <MobilePlayerbar />
            </Suspense>
        );
    }

    return (
        <div
            className={clsx(styles.container, spectrumStyles.host, PlaybackSelectors.mediaPlayer)}
            onClick={playerbarOpenDrawer ? handleToggleFullScreenPlayer : undefined}
            onMouseDownCapture={(e) => {
                mouseDownTarget.current = e.target;
            }}
        >
            <PlayerbarSpectrum hidden={isFullScreenPlayerExpanded || visualizerExpanded} />
            <DuetSeekBar />
            <NowPlaying />
            <Transport />
            <DuetLyrics />
            <PlayerbarUtilities />
        </div>
    );
};

const NowPlaying = () => {
    const navigate = useNavigate();
    const currentSong = usePlayerSong();
    const isRadioActive = useIsRadioActive();
    const { currentStationArt, metadata, stationName } = useRadioPlayer();
    const { bindings } = useHotkeySettings();
    const {
        expanded: isFullScreenPlayerExpanded,
        visualizerExpanded: isFullScreenVisualizerExpanded,
    } = useFullScreenPlayerStore();
    const setFullScreenPlayerStore = useSetFullScreenPlayerStore();

    useHotkeys([
        [
            bindings.toggleFullscreenPlayer.allowGlobal
                ? ''
                : bindings.toggleFullscreenPlayer.hotkey,
            () => {
                if (isFullScreenPlayerExpanded || isFullScreenVisualizerExpanded) {
                    setFullScreenPlayerStore({
                        expanded: false,
                        visualizerExpanded: false,
                        visualizerReturnToPlayer: false,
                    });
                } else {
                    setFullScreenPlayerStore({ expanded: true });
                }
            },
        ],
    ]);

    const handleClick = (e: MouseEvent) => {
        e.stopPropagation();
        if (isRadioActive) return navigate(AppRoute.RADIO);
        if (!currentSong) return;
        navigate(
            currentSong.albumId
                ? generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId: currentSong.albumId })
                : AppRoute.NOW_PLAYING,
        );
    };

    const handleContextMenu = (e: MouseEvent<HTMLElement>) => {
        e.preventDefault();
        e.stopPropagation();
        if (!currentSong || isRadioActive) return;
        ContextMenuController.call({
            cmd: { items: [currentSong], type: LibraryItem.SONG },
            event: e,
        });
    };

    const hasStationArt = Boolean(currentStationArt?.imageId || currentStationArt?.imageUrl);

    const content = (
        <>
            {isRadioActive && hasStationArt ? (
                <span className={styles.nowImage}>
                    <ItemImage
                        className={PlaybackSelectors.playerCoverArt}
                        enableDebounce={false}
                        enableViewport={false}
                        fetchPriority="high"
                        id={currentStationArt?.imageId ?? undefined}
                        itemType={LibraryItem.RADIO_STATION}
                        serverId={currentStationArt?.serverId}
                        src={currentStationArt?.imageUrl ?? ''}
                        thumbHash={currentStationArt?.thumbHash ?? null}
                        type="table"
                    />
                </span>
            ) : isRadioActive ? (
                <div
                    className={clsx(
                        styles.nowImage,
                        styles.radioImage,
                        PlaybackSelectors.playerCoverArt,
                    )}
                >
                    <Icon color="muted" icon="radio" size="lg" />
                </div>
            ) : (
                <span className={styles.nowImage}>
                    <ItemImage
                        blurHash={currentSong?.blurHash}
                        className={PlaybackSelectors.playerCoverArt}
                        enableDebounce={false}
                        enableViewport={false}
                        explicitStatus={currentSong?.explicitStatus}
                        fetchPriority="high"
                        id={currentSong?.imageId}
                        itemType={LibraryItem.SONG}
                        serverId={currentSong?._serverId}
                        thumbHash={currentSong?.thumbHash}
                        type="table"
                    />
                </span>
            )}
            <span className={styles.nowText}>
                <strong className={clsx(styles.nowTitle, PlaybackSelectors.songTitle)}>
                    {(isRadioActive ? metadata?.title || stationName : currentSong?.name) || '-'}
                </strong>
                <small className={clsx(styles.nowArtist, PlaybackSelectors.songArtist)}>
                    {(isRadioActive ? metadata?.artist : currentSong?.artistName) || ''}
                </small>
                {!isRadioActive && currentSong && (
                    <span className={clsx(styles.srOnly, PlaybackSelectors.songAlbum)}>
                        {currentSong.album}
                    </span>
                )}
            </span>
        </>
    );

    if (!isRadioActive && !currentSong) return <div className={styles.now}>{content}</div>;

    return (
        <button
            className={clsx(styles.now, styles.clickable)}
            onClick={handleClick}
            onContextMenu={handleContextMenu}
            type="button"
        >
            {content}
        </button>
    );
};

const Transport = () => {
    const { t } = useTranslation();
    const { id: songId } = usePlayerSongProperties(['id']);
    const status = usePlayerStatus();
    const { mediaNext, mediaPrevious, mediaTogglePlayPause } = usePlayer();
    const isRadioActive = useIsRadioActive();
    const isPlayingRadio = useIsPlayingRadio();
    const { pause, play, stop } = useRadioControls();

    const isPaused = isRadioActive ? !isPlayingRadio : status !== PlayerStatus.PLAYING;

    return (
        <div className={styles.transport}>
            <ActionIcon
                aria-label={t('player.previous')}
                disabled={isRadioActive}
                icon="mediaPrevious"
                iconProps={{ fill: 'default', size: 'lg' }}
                onClick={(e) => mediaPrevious(e.altKey)}
                size="lg"
                stopsPropagation
                tooltip={{ label: t('player.previous'), openDelay: 500 }}
                variant="subtle"
            />
            <ActionIcon
                aria-label={isPaused ? t('player.play') : t('player.pause')}
                className={clsx(
                    styles.play,
                    isPaused
                        ? PlaybackSelectors.playerStatePaused
                        : PlaybackSelectors.playerStatePlaying,
                )}
                disabled={!isRadioActive && !songId}
                icon={isPaused ? 'mediaPlay' : 'mediaPause'}
                iconProps={{ fill: 'inherit', size: 'lg' }}
                onClick={() => {
                    if (!isRadioActive) return mediaTogglePlayPause();
                    if (isPlayingRadio) pause();
                    else play();
                }}
                stopsPropagation
                variant="transparent"
            />
            {isRadioActive ? (
                <ActionIcon
                    aria-label={t('player.stop')}
                    icon="mediaStop"
                    iconProps={{ fill: 'default', size: 'lg' }}
                    onClick={stop}
                    size="lg"
                    stopsPropagation
                    tooltip={{ label: t('player.stop'), openDelay: 500 }}
                    variant="subtle"
                />
            ) : (
                <ActionIcon
                    aria-label={t('player.next')}
                    icon="mediaNext"
                    iconProps={{ fill: 'default', size: 'lg' }}
                    onClick={(e) => mediaNext(e.altKey)}
                    size="lg"
                    stopsPropagation
                    tooltip={{ label: t('player.next'), openDelay: 500 }}
                    variant="subtle"
                />
            )}
        </div>
    );
};
