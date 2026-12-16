import type { WheelEvent } from 'react';

import isElectron from 'is-electron';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DlnaDevice, GroupMember } from './dlna/types';

import { playerHandoff } from '../audio-player/engine/player-handoff';

import { DeviceList } from '/@/renderer/features/player/components/dlna/device-list';
import { GroupBuilder } from '/@/renderer/features/player/components/dlna/group-builder';
import { SpeakerPropertiesButton } from '/@/renderer/features/player/components/dlna/speaker-properties-button';
import { CustomPlayerbarSlider } from '/@/renderer/features/player/components/playerbar-slider';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import {
    usePlaybackSettings,
    usePlayerActions,
    usePlayerMuted,
    usePlayerStore,
    usePlayerVolume,
    useSettingsStoreActions,
    useVolumeWheelStep,
} from '/@/renderer/store';
import { useSettingsStore } from '/@/renderer/store/settings.store';
import { useTimestampStoreBase } from '/@/renderer/store/timestamp.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { AppIcon } from '/@/shared/components/icon/icon';
import { Paper } from '/@/shared/components/paper/paper';
import { Popover } from '/@/shared/components/popover/popover';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { useThrottledCallback } from '/@/shared/hooks/use-throttled-callback';
import { PlayerStatus, PlayerType } from '/@/shared/types/types';

const dlnaPlayer = isElectron() ? window.api.dlnaPlayer : null;
const dlnaPlayerListener = isElectron() ? window.api.dlnaPlayerListener : null;
const ipc = isElectron() ? window.api.ipc : null;

type Screen = 'connected' | 'connecting' | 'expand-group' | 'group' | 'group-build' | 'idle';

function isSonosDevice(device: DlnaDevice): boolean {
    return device.id.toUpperCase().includes('RINCON');
}

const VolumeRow = ({
    muted,
    name,
    onMuteToggle,
    onVolume,
    volume,
}: {
    muted: boolean;
    name: string;
    onMuteToggle: () => void;
    onVolume: (volume: number) => void;
    volume: number;
}) => {
    const { t } = useTranslation();
    const wheelStep = useVolumeWheelStep();
    const [value, setValue] = useState(volume);
    const sendVolume = useThrottledCallback(onVolume, 100);

    useEffect(() => setValue(volume), [volume]);

    const change = (next: number) => {
        setValue(next);
        sendVolume(next);
    };

    const handleWheel = (event: WheelEvent<HTMLButtonElement | HTMLDivElement>) => {
        event.stopPropagation();
        const up = event.deltaY <= 0 && event.deltaX <= 0;
        change(Math.min(100, Math.max(0, value + (up ? wheelStep : -wheelStep))));
    };

    return (
        <Group gap="xs" wrap="nowrap">
            <ActionIcon
                aria-label={`${muted ? t('player.unmute', { defaultValue: 'Unmute' }) : t('player.mute')} ${name}`}
                icon={muted ? 'volumeMute' : value > 50 ? 'volumeMax' : 'volumeNormal'}
                iconProps={{ color: muted ? 'muted' : undefined, size: 'lg' }}
                onClick={(event) => {
                    event.stopPropagation();
                    onMuteToggle();
                }}
                onWheel={handleWheel}
                size="sm"
                tooltip={{ label: muted ? t('player.muted') : t('player.mute'), openDelay: 0 }}
                variant="subtle"
            />
            <CustomPlayerbarSlider
                flex={1}
                max={100}
                min={0}
                onChange={change}
                onWheel={handleWheel}
                size={6}
                thumbLabel={t('dlna.volume.label', { name })}
                value={value}
            />
        </Group>
    );
};

// Writes state directly: setSettings deep-merges with lodash, which skips undefined values,
// so it can never clear the saved pre-cast volume/type. Left behind, those reset the player
// type on every launch.
const endCastSettings = (type?: PlayerType) =>
    useSettingsStore.setState((state) => {
        if (type) state.playback.type = type;
        state.playback.previousLocalVolume = undefined;
        state.playback.previousPlayerType = undefined;
    });

export const DlnaCastButton = () => {
    const { setSettings } = useSettingsStoreActions();
    const { t } = useTranslation();
    const { mediaPause, setVolume } = usePlayerActions();
    const { mediaToggleMute } = usePlayer();
    const volume = usePlayerVolume();
    const muted = usePlayerMuted();
    const [memberMutes, setMemberMutes] = useState<Record<string, boolean>>({});
    const settings = usePlaybackSettings();

    const [screen, setScreen] = useState<Screen>('idle');
    const [showPopover, setShowPopover] = useState(false);
    const [devices, setDevices] = useState<DlnaDevice[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [connectedDeviceName, setConnectedDeviceName] = useState('');
    const [groupMemberList, setGroupMemberList] = useState<GroupMember[]>([]);
    const [isShiftDown, setIsShiftDown] = useState(false);
    const coordinatorRef = useRef<DlnaDevice | null>(null);

    const previousPlayerTypeRef = useRef<PlayerType>(
        settings.type === PlayerType.DLNA ? PlayerType.WEB : settings.type,
    );

    const isConnected = settings.type === PlayerType.DLNA;
    const hasSonosDevices = devices.some(isSonosDevice);
    useEffect(() => {
        if (!showPopover) return;
        const onKey = (e: KeyboardEvent) => setIsShiftDown(e.shiftKey);
        window.addEventListener('keydown', onKey);
        window.addEventListener('keyup', onKey);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('keyup', onKey);
            setIsShiftDown(false);
        };
    }, [showPopover]);
    useEffect(() => {
        if (!dlnaPlayerListener) return;
        const handler = (
            _: unknown,
            payload: { message: string; type: 'error' | 'info' | 'warning' },
        ) => {
            if (payload.type === 'error') {
                toast.error({ message: payload.message });
            } else if (payload.type === 'warning') {
                toast.warn?.({ message: payload.message });
            } else {
                toast.info?.({ message: payload.message });
            }
        };
        return dlnaPlayerListener.rendererDlnaToast(handler);
    }, []);

    useEffect(() => {
        if (!dlnaPlayerListener) return;
        const handleGroupState = (_: unknown, state: GroupMember[]) => {
            setGroupMemberList(state);
            if (state.length > 1) {
                setScreen('group');
                setConnectedDeviceName(t('dlna.castingToGroup', { count: state.length }));
            } else if (state.length === 1) {
                setScreen('connected');
                setConnectedDeviceName(state[0].device.name);
                coordinatorRef.current = state[0].device as DlnaDevice;
            } else {
                if (coordinatorRef.current) {
                    setScreen('connected');
                    setConnectedDeviceName(coordinatorRef.current.name);
                    setGroupMemberList([
                        { device: coordinatorRef.current, isCoordinator: true, volume: 50 },
                    ]);
                }
            }
        };
        return dlnaPlayerListener.rendererDlnaGroupState(handleGroupState);
    }, [t]);
    useEffect(() => {
        if (!dlnaPlayerListener || !isConnected) return;
        return dlnaPlayerListener.rendererDlnaGroupMemberVolume(
            (_: unknown, payload: { deviceId: string; volume: number }) =>
                setGroupMemberList((current) =>
                    current.map((m) =>
                        m.device.id === payload.deviceId ? { ...m, volume: payload.volume } : m,
                    ),
                ),
        );
    }, [isConnected]);

    const setMemberVolume = useCallback((deviceId: string, next: number) => {
        void dlnaPlayer?.setGroupMemberVolume(deviceId, next);
        setGroupMemberList((current) =>
            current.map((m) => (m.device.id === deviceId ? { ...m, volume: next } : m)),
        );
    }, []);

    const toggleMemberMute = (deviceId: string) => {
        const next = !memberMutes[deviceId];
        ipc?.send('dlna-group-member-mute', { deviceId, muted: next });
        setMemberMutes((current) => ({ ...current, [deviceId]: next }));
    };

    const memberVolume = (member: GroupMember) => (member.isCoordinator ? volume : member.volume);
    const memberMuted = (member: GroupMember) =>
        member.isCoordinator ? muted : (memberMutes[member.device.id] ?? false);
    const groupVolume = groupMemberList.length
        ? Math.round(
              groupMemberList.reduce((sum, m) => sum + memberVolume(m), 0) / groupMemberList.length,
          )
        : volume;
    const isGroupMuted = groupMemberList.length > 0 && groupMemberList.every(memberMuted);

    const setGroupVolume = (next: number) => {
        for (const member of groupMemberList) {
            if (member.isCoordinator) setVolume(next);
            else setMemberVolume(member.device.id, next);
        }
    };

    const toggleGroupMute = () => {
        const next = !isGroupMuted;
        for (const member of groupMemberList) {
            if (memberMuted(member) === next) continue;
            if (member.isCoordinator) mediaToggleMute();
            else toggleMemberMute(member.device.id);
        }
    };

    useEffect(() => {
        if (!dlnaPlayerListener) return;
        const handleDiscoveryUpdate = (_: unknown, updated: DlnaDevice[]) => {
            setDevices((current) => {
                if (screen !== 'idle') return current;
                const hasNewGroups = updated.some((d) => d.groupMembers);
                if (!hasNewGroups) return current;
                return updated;
            });
        };
        return dlnaPlayerListener.rendererDlnaDiscoveryUpdate(handleDiscoveryUpdate);
    }, [screen]);

    const handleDiscover = useCallback(async () => {
        if (!dlnaPlayer) return;
        setDevices([]);
        setIsLoading(true);
        try {
            setDevices(await dlnaPlayer.discover());
        } catch {
            setDevices([]);
        } finally {
            setIsLoading(false);
        }
    }, []);

    const refreshGroupState = useCallback(async () => {
        if (!dlnaPlayer) return;
        try {
            setGroupMemberList(await dlnaPlayer.getGroupState());
        } catch {
            // Catch
        }
    }, []);

    const handleSelect = useCallback(
        async (device: DlnaDevice) => {
            if (!dlnaPlayer) return;
            const currentTimestamp = useTimestampStoreBase.getState().timestamp;
            const localWasPlaying =
                usePlayerStore.getState().player.status === PlayerStatus.PLAYING;
            playerHandoff.pendingDlnaSeek = localWasPlaying ? currentTimestamp : -1;
            playerHandoff.deviceAlreadyPlaying = false;
            playerHandoff.deviceWasPaused = false;
            if (settings.type !== PlayerType.DLNA) {
                previousPlayerTypeRef.current = settings.type;
            }
            setScreen('connecting');
            const result = await dlnaPlayer.connect(device);
            if (result.success) {
                coordinatorRef.current = device;
                setVolume(result.volume);
                if (
                    !localWasPlaying &&
                    result.currentUri &&
                    result.currentTransportState !== 'STOPPED'
                ) {
                    if (result.currentTransportState === 'PAUSED_PLAYBACK') {
                        playerHandoff.deviceAlreadyPlaying = true;
                        playerHandoff.deviceWasPaused = true;
                    } else {
                        playerHandoff.pendingDlnaSeek = -1;
                        playerHandoff.deviceAlreadyPlaying = true;
                        playerHandoff.deviceWasPaused = false;
                    }
                }
                setSettings({
                    playback: {
                        ...settings,
                        previousLocalVolume: volume,
                        previousPlayerType:
                            settings.type !== PlayerType.DLNA ? settings.type : PlayerType.WEB,
                        type: PlayerType.DLNA,
                    },
                });
                if (device.groupMembers && device.groupMembers.length > 1) {
                    const initialMembers: GroupMember[] = device.groupMembers.map((m) => ({
                        device: m as DlnaDevice,
                        isCoordinator: m.id === device.id,
                        volume: m.id === device.id ? result.volume : 50,
                    }));
                    setGroupMemberList(initialMembers);
                    setConnectedDeviceName(
                        t('dlna.castingToGroup', { count: initialMembers.length }),
                    );
                    setScreen('group');
                } else {
                    setConnectedDeviceName(device.name);
                    setGroupMemberList([{ device, isCoordinator: true, volume: result.volume }]);
                    setScreen('connected');
                }
            } else {
                playerHandoff.pendingDlnaSeek = -1;
                setScreen('idle');
            }
        },
        [setSettings, setVolume, settings, volume, t],
    );

    const handleGroupConfirm = useCallback(
        async (selected: DlnaDevice[], coordinator: DlnaDevice) => {
            if (!dlnaPlayer || selected.length < 2) return;
            const currentTimestamp = useTimestampStoreBase.getState().timestamp;
            const localWasPlaying =
                usePlayerStore.getState().player.status === PlayerStatus.PLAYING;
            playerHandoff.pendingDlnaSeek = localWasPlaying ? currentTimestamp : -1;
            playerHandoff.deviceAlreadyPlaying = false;
            playerHandoff.deviceWasPaused = false;
            if (settings.type !== PlayerType.DLNA) {
                previousPlayerTypeRef.current = settings.type;
            }
            setScreen('connecting');
            const result = await dlnaPlayer.connect(coordinator);
            if (!result.success) {
                playerHandoff.pendingDlnaSeek = -1;
                setScreen('group-build');
                return;
            }
            if (
                !localWasPlaying &&
                result.currentUri &&
                result.currentTransportState !== 'STOPPED'
            ) {
                if (result.currentTransportState === 'PAUSED_PLAYBACK') {
                    playerHandoff.deviceAlreadyPlaying = true;
                    playerHandoff.deviceWasPaused = true;
                } else {
                    playerHandoff.pendingDlnaSeek = -1;
                    playerHandoff.deviceAlreadyPlaying = true;
                    playerHandoff.deviceWasPaused = false;
                }
            }
            coordinatorRef.current = coordinator;
            setVolume(result.volume);
            setSettings({
                playback: {
                    ...settings,
                    previousLocalVolume: volume,
                    previousPlayerType:
                        settings.type !== PlayerType.DLNA ? settings.type : PlayerType.WEB,
                    type: PlayerType.DLNA,
                },
            });
            const initialMembers: GroupMember[] = [
                { device: coordinator, isCoordinator: true, volume: result.volume },
            ];
            for (const member of selected.filter((d) => d.id !== coordinator.id)) {
                const r = await dlnaPlayer.addGroupMember(member);
                if (r.success) {
                    initialMembers.push({ device: member, isCoordinator: false, volume: 50 });
                } else {
                    toast.error({
                        message: t('dlna.group.failedToAddMessage', { name: member.name }),
                        title: t('dlna.group.failedToAddTitle'),
                    });
                }
            }
            setGroupMemberList(initialMembers);
            setConnectedDeviceName(t('dlna.castingToGroup', { count: initialMembers.length }));
            setScreen('group');
        },
        [setSettings, setVolume, settings, volume, t],
    );

    const handleExpandGroupConfirm = useCallback(
        async (selected: DlnaDevice[], coordinator: DlnaDevice) => {
            if (!dlnaPlayer) return;
            const toAdd = selected.filter((d) => d.id !== coordinator.id);
            const newMembers = [...groupMemberList];
            for (const member of toAdd) {
                const r = await dlnaPlayer.addGroupMember(member);
                if (r.success) {
                    newMembers.push({ device: member, isCoordinator: false, volume: 50 });
                } else {
                    toast.error({
                        message: t('dlna.group.failedToAddMessage', { name: member.name }),
                        title: t('dlna.group.failedToAddTitle'),
                    });
                }
            }
            setGroupMemberList(newMembers);
            setConnectedDeviceName(t('dlna.castingToGroup', { count: newMembers.length }));
            setScreen('group');
        },
        [groupMemberList, t],
    );

    const handleRemoveMember = useCallback(
        async (deviceId: string) => {
            if (!dlnaPlayer) return;
            await dlnaPlayer.removeGroupMember(deviceId);
            setMemberMutes((current) => {
                const next = { ...current };
                delete next[deviceId];
                return next;
            });
            setGroupMemberList((prev) => {
                const next = prev.filter((m) => m.device.id !== deviceId);
                if (next.length === 1) {
                    setConnectedDeviceName(next[0].device.name);
                    setScreen('connected');
                } else {
                    setConnectedDeviceName(t('dlna.castingToGroup', { count: next.length }));
                }
                return next;
            });
        },
        [t],
    );

    const handleDisconnect = useCallback(async () => {
        if (!dlnaPlayer) return;
        const position = await dlnaPlayer.getPosition();
        if (position > 0) playerHandoff.pendingLocalSeek = position;

        if (isShiftDown) {
            await dlnaPlayer.disconnectPassive();
            mediaPause?.();
        } else {
            await dlnaPlayer.disconnect();
        }

        setScreen('idle');
        setConnectedDeviceName('');
        setGroupMemberList([]);
        setMemberMutes({});
        coordinatorRef.current = null;
        setShowPopover(false);
        const nextType =
            previousPlayerTypeRef.current === PlayerType.DLNA
                ? PlayerType.WEB
                : previousPlayerTypeRef.current;
        if (settings.previousLocalVolume !== undefined) setVolume(settings.previousLocalVolume);
        endCastSettings(nextType);
        setDevices([]);
        void handleDiscover();
    }, [setVolume, settings, handleDiscover, mediaPause, isShiftDown]);

    useEffect(() => {
        // App was closed while casting: go back to the pre-cast player. Otherwise only drop
        // stale cast leftovers, never touch the chosen player type.
        if (settings.type !== PlayerType.DLNA) {
            if (settings.previousLocalVolume !== undefined) endCastSettings();
            return;
        }
        endCastSettings(
            !settings.previousPlayerType || settings.previousPlayerType === PlayerType.DLNA
                ? PlayerType.WEB
                : settings.previousPlayerType,
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!isElectron()) return null;

    const expandGroupDevices = devices.filter(
        (d) =>
            d.id === coordinatorRef.current?.id ||
            (isSonosDevice(d) &&
                !d.groupMembers &&
                !groupMemberList.some((m) => m.device.id === d.id)),
    );

    const isStereoPair = groupMemberList.some((m) => m.device.isPair);
    const coordinatorVolumeRow = (
        <VolumeRow
            muted={muted}
            name={coordinatorRef.current?.name ?? connectedDeviceName}
            onMuteToggle={mediaToggleMute}
            onVolume={setVolume}
            volume={volume}
        />
    );

    const castLabel = isConnected
        ? screen === 'group'
            ? t('dlna.castingToGroup', { count: groupMemberList.length })
            : t('dlna.castingToDevice', { name: connectedDeviceName })
        : t('dlna.castToDevice');

    return (
        <Popover onChange={setShowPopover} opened={showPopover} position="top">
            <Popover.Target>
                <ActionIcon
                    aria-label={castLabel}
                    icon="cast"
                    iconProps={{ color: isConnected ? 'primary' : undefined, size: 'lg' }}
                    onClick={(e) => {
                        e.stopPropagation();
                        const opening = !showPopover;
                        setShowPopover(opening);
                        if (opening) {
                            if (!isConnected) {
                                setScreen('idle');
                                void handleDiscover();
                            } else {
                                void refreshGroupState();
                            }
                        }
                    }}
                    size="sm"
                    tooltip={{ label: castLabel, openDelay: 0 }}
                    variant="subtle"
                />
            </Popover.Target>

            <Popover.Dropdown
                onClick={(event) => event.stopPropagation()}
                p="sm"
                style={{ maxHeight: '80dvh', minWidth: 340, overflowY: 'auto' }}
            >
                <Paper p="md" radius="md">
                    {screen === 'connecting' && (
                        <Group p="sm">
                            <Spinner size="sm" />
                            <Text c="dimmed">{t('dlna.connecting')}</Text>
                        </Group>
                    )}
                    {screen === 'group-build' && (
                        <GroupBuilder
                            devices={devices}
                            isLoading={isLoading}
                            onCancel={() => setScreen('idle')}
                            onConfirm={handleGroupConfirm}
                            onRefresh={handleDiscover}
                        />
                    )}
                    {screen === 'expand-group' && coordinatorRef.current && (
                        <GroupBuilder
                            devices={expandGroupDevices}
                            isLoading={isLoading}
                            lockedCoordinator={coordinatorRef.current}
                            onCancel={() =>
                                setScreen(groupMemberList.length > 1 ? 'group' : 'connected')
                            }
                            onConfirm={handleExpandGroupConfirm}
                            onRefresh={handleDiscover}
                        />
                    )}
                    {screen === 'idle' && (
                        <>
                            <Text fw="600" pb="md" size="sm" ta="center">
                                {t('dlna.devices')}
                            </Text>
                            {devices
                                .filter((d) => d.groupMembers && d.groupMembers.length > 1)
                                .map((groupDevice) => (
                                    <div
                                        key={groupDevice.id}
                                        onClick={() => void handleSelect(groupDevice)}
                                        style={{
                                            borderRadius: 6,
                                            cursor: 'pointer',
                                            marginBottom: 4,
                                            padding: '8px 10px',
                                        }}
                                    >
                                        <Text fw={600} size="sm">
                                            {groupDevice.name}
                                        </Text>
                                        {groupDevice.groupMembers!.map((m) => (
                                            <Text
                                                c="dimmed"
                                                fw={m.id === groupDevice.id ? 700 : 400}
                                                key={m.id}
                                                size="xs"
                                                style={{ paddingLeft: 8 }}
                                            >
                                                {m.name}
                                            </Text>
                                        ))}
                                    </div>
                                ))}
                            <DeviceList
                                devices={devices.filter(
                                    (d) => !d.groupMembers || d.groupMembers.length <= 1,
                                )}
                                isLoading={isLoading}
                                onSelect={handleSelect}
                                showEmptyState={devices.length === 0}
                            />
                            {!isLoading && (
                                <Group gap="xs" mt="sm">
                                    <Button
                                        flex={
                                            hasSonosDevices && devices.length >= 2 ? 1 : undefined
                                        }
                                        fullWidth={!hasSonosDevices || devices.length < 2}
                                        leftSection={<AppIcon.refresh size={12} />}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            void handleDiscover();
                                        }}
                                        size="xs"
                                        variant="outline"
                                    >
                                        {t('dlna.group.refresh')}
                                    </Button>
                                    {hasSonosDevices && devices.length >= 2 && (
                                        <Button
                                            flex={1}
                                            leftSection={<AppIcon.group size={12} />}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setScreen('group-build');
                                            }}
                                            size="xs"
                                            variant="outline"
                                        >
                                            {t('dlna.createGroup')}
                                        </Button>
                                    )}
                                </Group>
                            )}
                        </>
                    )}
                    {screen === 'connected' && (
                        <>
                            <Text fw="600" pb="md" size="sm" ta="center">
                                {t('dlna.nowCasting')}
                            </Text>

                            <Group justify="space-between">
                                <Text c="dimmed" size="sm">
                                    {connectedDeviceName}
                                </Text>
                                {coordinatorRef.current &&
                                    isSonosDevice(coordinatorRef.current) && (
                                        <SpeakerPropertiesButton
                                            deviceId={coordinatorRef.current.id}
                                            deviceName={coordinatorRef.current.name}
                                        />
                                    )}
                            </Group>
                            {coordinatorVolumeRow}
                            <Group gap="xs" mt="sm">
                                {coordinatorRef.current &&
                                    isSonosDevice(coordinatorRef.current) && (
                                        <Button
                                            flex={1}
                                            leftSection={<AppIcon.group size={12} />}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setScreen('expand-group');
                                                void handleDiscover();
                                            }}
                                            size="xs"
                                            variant="outline"
                                        >
                                            {t('dlna.group.addToGroup')}
                                        </Button>
                                    )}
                                <Button
                                    color={isShiftDown ? 'white' : 'red'}
                                    flex={1}
                                    onClick={handleDisconnect}
                                    size="xs"
                                    style={{
                                        color: isShiftDown
                                            ? undefined
                                            : 'var(--theme-colors-state-error)',
                                    }}
                                    variant="outline"
                                >
                                    {t('dlna.disconnect')}
                                </Button>
                            </Group>
                            <Text
                                c="dimmed"
                                mt={6}
                                size="xs"
                                style={{
                                    opacity: isShiftDown ? 0 : 1,
                                    textAlign: 'center',
                                    transition: 'opacity 150ms',
                                }}
                            >
                                {t('dlna.shiftDisconnectHint')}
                            </Text>
                        </>
                    )}
                    {screen === 'group' && (
                        <>
                            <Text fw="600" pb="md" size="sm" ta="center">
                                {t('dlna.group.title', { count: groupMemberList.length })}
                            </Text>

                            {isStereoPair ? (
                                coordinatorVolumeRow
                            ) : (
                                <div style={{ paddingBottom: 8 }}>
                                    <Text c="dimmed" size="sm">
                                        {t('dlna.group.volume')}
                                    </Text>
                                    <VolumeRow
                                        muted={isGroupMuted}
                                        name={t('dlna.group.label')}
                                        onMuteToggle={toggleGroupMute}
                                        onVolume={setGroupVolume}
                                        volume={groupVolume}
                                    />
                                </div>
                            )}
                            {groupMemberList.map((member) => (
                                <div key={member.device.id} style={{ padding: '4px 0' }}>
                                    <Group justify="space-between">
                                        <Group>
                                            <Text
                                                c={member.isCoordinator ? 'primary' : undefined}
                                                size="sm"
                                            >
                                                {member.device.name}
                                            </Text>
                                            {member.isCoordinator && <AppIcon.star size={12} />}
                                        </Group>

                                        <Group gap="xs">
                                            {!member.isCoordinator && !member.device.isPair && (
                                                <Button
                                                    color="red"
                                                    onClick={() =>
                                                        handleRemoveMember(member.device.id)
                                                    }
                                                    size="compact-xs"
                                                    style={{
                                                        color: 'var(--theme-colors-state-error)',
                                                    }}
                                                    variant="subtle"
                                                >
                                                    {t('dlna.group.remove')}
                                                </Button>
                                            )}
                                            {isSonosDevice(member.device) && (
                                                <SpeakerPropertiesButton
                                                    deviceId={member.device.id}
                                                    deviceName={member.device.name}
                                                />
                                            )}
                                        </Group>
                                    </Group>
                                    {!isStereoPair &&
                                        (member.isCoordinator ? (
                                            coordinatorVolumeRow
                                        ) : (
                                            <VolumeRow
                                                muted={memberMutes[member.device.id] ?? false}
                                                name={member.device.name}
                                                onMuteToggle={() =>
                                                    toggleMemberMute(member.device.id)
                                                }
                                                onVolume={(v) =>
                                                    setMemberVolume(member.device.id, v)
                                                }
                                                volume={member.volume}
                                            />
                                        ))}
                                </div>
                            ))}

                            <Group gap="xs" mt="sm">
                                <Button
                                    flex={1}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setScreen('expand-group');
                                        void handleDiscover();
                                    }}
                                    size="xs"
                                    variant="outline"
                                >
                                    {t('dlna.group.addSpeaker')}
                                </Button>
                                <Button
                                    color={isShiftDown ? 'white' : 'red'}
                                    flex={1}
                                    onClick={handleDisconnect}
                                    size="xs"
                                    style={{
                                        color: isShiftDown
                                            ? undefined
                                            : 'var(--theme-colors-state-error)',
                                    }}
                                    variant="outline"
                                >
                                    {t('dlna.disconnect')}
                                </Button>
                            </Group>
                            <Text
                                c="dimmed"
                                mt={6}
                                size="xs"
                                style={{
                                    opacity: isShiftDown ? 0 : 1,
                                    textAlign: 'center',
                                    transition: 'opacity 150ms',
                                }}
                            >
                                {t('dlna.shiftDisconnectHint')}
                            </Text>
                        </>
                    )}
                </Paper>
            </Popover.Dropdown>
        </Popover>
    );
};
