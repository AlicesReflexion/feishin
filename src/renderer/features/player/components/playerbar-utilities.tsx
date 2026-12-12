import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './playerbar-utilities.module.css';

import { PlayQueuePanel } from '/@/renderer/features/now-playing/components/popover-play-queue';
import { AutoDJPanel } from '/@/renderer/features/player/components/auto-dj-panel';
import { DlnaCastButton } from '/@/renderer/features/player/components/dlna-cast-button';
import { PlayerConfigPanel } from '/@/renderer/features/player/components/player-config';
import { openShuffleAllModal } from '/@/renderer/features/player/components/shuffle-all-modal';
import { SleepTimerPanel } from '/@/renderer/features/player/components/sleep-timer-button';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { useIsRadioActive } from '/@/renderer/features/radio/hooks/use-radio-player';
import { useSetRating } from '/@/renderer/features/shared/hooks/use-set-rating';
import { useCreateFavorite } from '/@/renderer/features/shared/mutations/create-favorite-mutation';
import { useDeleteFavorite } from '/@/renderer/features/shared/mutations/delete-favorite-mutation';
import { useHotkeys } from '/@/renderer/hooks/use-hotkeys';
import {
    useAutoDJSettings,
    useHotkeySettings,
    usePlayerData,
    usePlayerRepeat,
    usePlayerShuffle,
    usePlayerSong,
    useSetFullScreenPlayerStore,
    useVolumeWheelStep,
} from '/@/renderer/store';
import { useSleepTimerActive } from '/@/renderer/store/sleep-timer.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { AppIcon, Icon } from '/@/shared/components/icon/icon';
import { Popover } from '/@/shared/components/popover/popover';
import { useThrottledCallback } from '/@/shared/hooks/use-throttled-callback';
import { LibraryItem, QueueSong } from '/@/shared/types/domain-types';
import { PlayerRepeat, PlayerShuffle } from '/@/shared/types/types';

export const PlayerbarUtilities = () => {
    usePlayerbarHotkeys();

    return (
        <div className={styles.utilities}>
            <FavoriteButton />
            <DlnaCastButton />
            <OverflowMenu />
        </div>
    );
};

// Keyboard-only controls whose buttons no longer live in the bar.
const usePlayerbarHotkeys = () => {
    const { bindings } = useHotkeySettings();
    const currentSong = usePlayerSong();
    const setRating = useSetRating();
    const volumeWheelStep = useVolumeWheelStep();
    const { decreaseVolume, increaseVolume, mediaToggleMute } = usePlayer();

    const volumeDown = useThrottledCallback(() => decreaseVolume(volumeWheelStep), 100);
    const volumeUp = useThrottledCallback(() => increaseVolume(volumeWheelStep), 100);

    const rate = (rating: number) => {
        if (!currentSong) return;
        setRating(currentSong._serverId, [currentSong.id], LibraryItem.SONG, rating);
    };

    const local = (binding: { hotkey: string; isGlobal: boolean }) =>
        binding.isGlobal ? '' : binding.hotkey;

    useHotkeys([
        [local(bindings.volumeDown), volumeDown],
        [local(bindings.volumeUp), volumeUp],
        [local(bindings.volumeMute), mediaToggleMute],
        [local(bindings.rate0), () => rate(0)],
        [local(bindings.rate1), () => rate(1)],
        [local(bindings.rate2), () => rate(2)],
        [local(bindings.rate3), () => rate(3)],
        [local(bindings.rate4), () => rate(4)],
        [local(bindings.rate5), () => rate(5)],
    ]);
};

const FavoriteButton = () => {
    const { t } = useTranslation();
    const currentSong = usePlayerSong();
    const { previousSong } = usePlayerData();
    const { bindings } = useHotkeySettings();
    const isRadioActive = useIsRadioActive();
    const createFavorite = useCreateFavorite({});
    const deleteFavorite = useDeleteFavorite({});

    const setFavorite = (song: QueueSong | undefined, favorite: boolean) => {
        if (!song?.id) return;
        const args = {
            apiClientProps: { serverId: song._serverId || '' },
            query: { id: [song.id], type: LibraryItem.SONG },
        };
        if (favorite) createFavorite.mutate(args);
        else deleteFavorite.mutate(args);
    };

    const local = (binding: { hotkey: string; isGlobal: boolean }) =>
        binding.isGlobal ? '' : binding.hotkey;

    useHotkeys([
        [local(bindings.favoriteCurrentAdd), () => setFavorite(currentSong, true)],
        [local(bindings.favoriteCurrentRemove), () => setFavorite(currentSong, false)],
        [
            local(bindings.favoriteCurrentToggle),
            () => setFavorite(currentSong, !currentSong?.userFavorite),
        ],
        [local(bindings.favoritePreviousAdd), () => setFavorite(previousSong, true)],
        [local(bindings.favoritePreviousRemove), () => setFavorite(previousSong, false)],
        [
            local(bindings.favoritePreviousToggle),
            () => setFavorite(previousSong, !previousSong?.userFavorite),
        ],
    ]);

    const isFavorite = Boolean(currentSong?.userFavorite);

    return (
        <ActionIcon
            aria-label={isFavorite ? t('player.unfavorite') : t('player.favorite')}
            disabled={isRadioActive || !currentSong?.id}
            icon="favorite"
            iconProps={{
                color: isFavorite ? 'primary' : undefined,
                fill: isFavorite ? 'primary' : undefined,
                size: 'xl',
            }}
            onClick={() => setFavorite(currentSong, !isFavorite)}
            size="lg"
            stopsPropagation
            tooltip={{
                label: isFavorite ? t('player.unfavorite') : t('player.favorite'),
                openDelay: 0,
            }}
            variant="subtle"
        />
    );
};

type OverflowView = 'autodj' | 'config' | 'menu' | 'queue' | 'sleep';

const OverflowMenu = () => {
    const { t } = useTranslation();
    const { bindings } = useHotkeySettings();
    const [opened, setOpened] = useState(false);
    const [view, setView] = useState<OverflowView>('menu');

    const open = (next: OverflowView) => {
        setView(next);
        setOpened(true);
    };
    const close = () => setOpened(false);

    useHotkeys([
        [
            bindings.toggleQueue.isGlobal ? '' : bindings.toggleQueue.hotkey,
            () => (opened && view === 'queue' ? close() : open('queue')),
        ],
    ]);

    const titles: Record<Exclude<OverflowView, 'menu'>, string> = {
        autodj: t('setting.autoDJ'),
        config: t('common.setting', { count: 2 }),
        queue: t('player.queueSection_queue'),
        sleep: t('player.sleepTimer'),
    };

    return (
        <Popover onChange={setOpened} opened={opened} position="top-end" returnFocus trapFocus>
            <Popover.Target>
                <ActionIcon
                    aria-label={t('player.more')}
                    className={styles.overflow}
                    icon="ellipsisHorizontal"
                    iconProps={{ size: 'lg' }}
                    onClick={() => (opened ? close() : open('menu'))}
                    size="lg"
                    stopsPropagation
                    tooltip={{ label: t('player.more'), openDelay: 500 }}
                    variant="subtle"
                />
            </Popover.Target>
            <Popover.Dropdown
                className={view === 'queue' ? styles.queueDropdown : styles.scrollDropdown}
                mah={view === 'queue' ? undefined : '80dvh'}
                maw={view === 'config' ? 720 : view === 'queue' ? 560 : 480}
                miw={view === 'menu' ? 260 : 320}
                onClick={(e) => e.stopPropagation()}
                p="sm"
            >
                {view === 'menu' ? (
                    <OverflowMenuItems onClose={close} onOpen={setView} />
                ) : (
                    <div className={styles.panel}>
                        <div className={styles.panelHeader}>
                            <ActionIcon
                                aria-label={t('common.back')}
                                icon="arrowLeft"
                                onClick={() => setView('menu')}
                                size="sm"
                                tooltip={{ label: t('common.back'), openDelay: 500 }}
                                variant="subtle"
                            />
                            <span>{titles[view]}</span>
                        </div>
                        <div className={styles.panelBody}>
                            {view === 'queue' && <PlayQueuePanel />}
                            {view === 'sleep' && <SleepTimerPanel onDone={close} />}
                            {view === 'autodj' && <AutoDJPanel />}
                            {view === 'config' && <PlayerConfigPanel />}
                        </div>
                    </div>
                )}
            </Popover.Dropdown>
        </Popover>
    );
};

const OverflowMenuItems = ({
    onClose,
    onOpen,
}: {
    onClose: () => void;
    onOpen: (view: OverflowView) => void;
}) => {
    const { t } = useTranslation();
    const shuffle = usePlayerShuffle();
    const repeat = usePlayerRepeat();
    const { toggleRepeat, toggleShuffle } = usePlayer();
    const setFullScreenPlayerStore = useSetFullScreenPlayerStore();
    const isSleepTimerActive = useSleepTimerActive();
    const { enabled: isAutoDJEnabled } = useAutoDJSettings();
    const isRadioActive = useIsRadioActive();
    const isShuffleOn = shuffle !== PlayerShuffle.NONE;

    return (
        <div className={styles.menu}>
            <MenuItem
                icon="queue"
                label={t('player.queueSection_queue')}
                onClick={() => onOpen('queue')}
            />
            <MenuItem
                active={isShuffleOn}
                disabled={isRadioActive}
                icon="mediaShuffle"
                label={t('player.shuffle', { context: isShuffleOn ? 'on' : 'off' })}
                onClick={toggleShuffle}
            />
            <MenuItem
                active={repeat !== PlayerRepeat.NONE}
                disabled={isRadioActive}
                icon={repeat === PlayerRepeat.ONE ? 'mediaRepeatOne' : 'mediaRepeat'}
                label={t('player.repeat', {
                    context:
                        repeat === PlayerRepeat.NONE
                            ? 'off'
                            : repeat === PlayerRepeat.ALL
                              ? 'all'
                              : 'one',
                })}
                onClick={toggleRepeat}
            />
            <MenuItem
                disabled={isRadioActive}
                icon="mediaRandom"
                label={t('form.shuffleAll.title')}
                onClick={() => {
                    onClose();
                    openShuffleAllModal();
                }}
            />
            <MenuItem
                icon="expand"
                label={t('player.toggleFullscreenPlayer')}
                onClick={() => {
                    onClose();
                    setFullScreenPlayerStore({ expanded: true });
                }}
            />
            <hr className={styles.divider} />
            <MenuItem
                active={isSleepTimerActive}
                icon={isSleepTimerActive ? 'sleepTimer' : 'sleepTimerOff'}
                label={t('player.sleepTimer')}
                onClick={() => onOpen('sleep')}
            />
            <MenuItem
                active={isAutoDJEnabled}
                icon="listInfinite"
                label={t('setting.autoDJ')}
                onClick={() => onOpen('autodj')}
            />
            <MenuItem
                icon="mediaSettings"
                label={t('common.setting', { count: 2 })}
                onClick={() => onOpen('config')}
            />
        </div>
    );
};

const MenuItem = ({
    active,
    disabled,
    icon,
    label,
    onClick,
}: {
    active?: boolean;
    disabled?: boolean;
    icon: keyof typeof AppIcon;
    label: string;
    onClick: () => void;
}) => (
    <button
        className={styles.menuItem}
        data-active={active || undefined}
        disabled={disabled}
        onClick={onClick}
        type="button"
    >
        <Icon color={active ? 'primary' : undefined} icon={icon} size="lg" />
        <span>{label}</span>
    </button>
);
