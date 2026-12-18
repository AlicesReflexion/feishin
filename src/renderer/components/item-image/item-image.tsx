import type { GeneralSettingsSchema } from '/@/renderer/store/settings-schema';
import type z from 'zod';

import { useReducedMotion } from 'motion/react';
import { memo, useEffect, useMemo, useRef } from 'react';

import styles from './item-image.module.css';

import { api } from '/@/renderer/api';
import {
    getServerById,
    useAuthStore,
    useCurrentServerId,
    useFullScreenPlayerStore,
    useImagePlaceholderPriority,
    useImageRes,
    useSettingsStore,
} from '/@/renderer/store';
import { logger } from '/@/renderer/utils/logger';
import { BaseImage, ImageProps } from '/@/shared/components/image/image';
import { useImageHashUrl } from '/@/shared/hooks/use-image-hash-url';
import { ExplicitStatus, ImageRequest, LibraryItem } from '/@/shared/types/domain-types';

const getUnloaderIcon = (itemType: LibraryItem) => {
    switch (itemType) {
        case LibraryItem.ALBUM:
            return 'emptyAlbumImage';
        case LibraryItem.ALBUM_ARTIST:
            return 'emptyArtistImage';
        case LibraryItem.ARTIST:
            return 'emptyArtistImage';
        case LibraryItem.GENRE:
            return 'emptyGenreImage';
        case LibraryItem.PLAYLIST:
            return 'emptyPlaylistImage';
        case LibraryItem.SONG:
            return 'emptySongImage';
        default:
            return 'emptyImage';
    }
};

const BaseItemImage = (
    props: Omit<ImageProps, 'id' | 'src'> & {
        animatedImageId?: string;
        blurHash?: null | string;
        dominantColor?: null | string;
        explicitStatus?: ExplicitStatus | null;
        id?: null | string;
        itemType: LibraryItem;
        serverId?: null | string;
        size?: number;
        src?: null | string;
        thumbHash?: null | string;
        type?: keyof z.infer<typeof GeneralSettingsSchema>['imageRes'];
    },
) => {
    const {
        animatedImageId,
        blurHash,
        dominantColor,
        explicitStatus,
        serverId,
        size,
        src,
        thumbHash,
        ...rest
    } = props;
    const blurExplicitImages = useSettingsStore((state) => state.general.blurExplicitImages);
    const imagePlaceholderPriority = useImagePlaceholderPriority();
    const hashUrl = useImageHashUrl(thumbHash, blurHash, dominantColor, imagePlaceholderPriority);

    const imageRequest = useItemImageRequest({
        id: props.id,
        imageUrl: src,
        itemType: props.itemType,
        serverId: serverId || undefined,
        size,
        type: props.type,
    });

    const isExplicit = blurExplicitImages && explicitStatus === ExplicitStatus.EXPLICIT;

    return (
        <BaseImage
            hashUrl={hashUrl}
            imageRequest={imageRequest}
            isExplicit={isExplicit}
            overlay={
                animatedImageId && !isExplicit ? (
                    <AnimatedCover id={animatedImageId} serverId={serverId || undefined} />
                ) : undefined
            }
            src={imageRequest?.url}
            unloaderIcon={getUnloaderIcon(props.itemType)}
            {...rest}
            id={props.id || undefined}
        />
    );
};

export const ItemImage = memo(BaseItemImage);

interface UseItemImageUrlProps {
    id?: null | string;
    imageUrl?: null | string;
    itemType: LibraryItem;
    serverId?: string;
    size?: number;
    type?: keyof z.infer<typeof GeneralSettingsSchema>['imageRes'];
    useRemoteUrl?: boolean;
}

export const useItemImageUrl = (args: UseItemImageUrlProps & { animated?: boolean }) => {
    const { animated, id, imageUrl, itemType, size, type, useRemoteUrl } = args;
    const serverId = useCurrentServerId();
    // Subsonic image URLs embed the credential, so rebuild them when it is refreshed
    const credential = useAuthStore(
        (state) => state.serverList[args.serverId || serverId]?.credential,
    );

    const imageRes = useImageRes();
    const sizeByType: number | undefined = type ? imageRes[type] : undefined;

    return useMemo(() => {
        if (imageUrl) {
            return imageUrl;
        }

        if (!id) {
            return undefined;
        }

        const targetServerId = args.serverId || serverId;
        let baseUrl: string | undefined;

        if (useRemoteUrl) {
            const server = getServerById(targetServerId);
            baseUrl = server?.remoteUrl || server?.url;
        }

        return (
            api.controller.getImageUrl({
                apiClientProps: { serverId: targetServerId },
                baseUrl,
                query: { animated, id, itemType, size: size ?? sizeByType },
            }) || undefined
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        animated,
        args.serverId,
        credential,
        id,
        imageUrl,
        itemType,
        serverId,
        size,
        sizeByType,
        useRemoteUrl,
    ]);
};

export function AnimatedCover({
    contain,
    fullscreen = false,
    id,
    serverId,
}: {
    contain?: boolean;
    fullscreen?: boolean;
    id: string;
    serverId?: string;
}) {
    const expanded = useFullScreenPlayerStore((state) => state.expanded);
    const reducedMotion = useReducedMotion();
    const url = useItemImageUrl({
        animated: true,
        id,
        itemType: fullscreen ? LibraryItem.SONG : LibraryItem.ALBUM,
        serverId,
    });
    const ref = useRef<HTMLVideoElement>(null);
    const active = !reducedMotion && (fullscreen || !expanded);

    useEffect(() => {
        const video = ref.current;
        if (!video || !url || !active) return;

        let timer: number;
        const unload = () => {
            window.clearTimeout(timer);
            if (video.hasAttribute('src')) {
                delete video.dataset.playing;
                video.removeAttribute('src');
                video.load();
            }
        };
        const update = () => {
            if (document.hidden) {
                unload();
                return;
            }
            // Skip covers passing through the viewport during fast scrolling.
            timer = window.setTimeout(
                () => {
                    video.src = url;
                },
                fullscreen ? 0 : 150,
            );
        };
        update();
        document.addEventListener('visibilitychange', update);
        return () => {
            document.removeEventListener('visibilitychange', update);
            unload();
        };
    }, [active, fullscreen, url]);

    if (!active || !url) return null;

    return (
        <video
            aria-hidden
            autoPlay
            className={styles.video}
            disablePictureInPicture
            disableRemotePlayback
            key={url}
            loop
            muted
            onError={({ currentTarget }) => {
                delete currentTarget.dataset.playing;
                logger.debug('Animated cover unavailable', { code: currentTarget.error?.code });
            }}
            onPlaying={({ currentTarget }) => {
                currentTarget.dataset.playing = 'true';
            }}
            playsInline
            ref={ref}
            style={contain ? { objectFit: 'contain' } : undefined}
        />
    );
}

export const useItemImageRequest = (args: UseItemImageUrlProps) => {
    const { id, imageUrl, itemType, size, type, useRemoteUrl } = args;
    const serverId = useCurrentServerId();
    // Subsonic image URLs embed the credential, so rebuild them when it is refreshed
    const credential = useAuthStore(
        (state) => state.serverList[args.serverId || serverId]?.credential,
    );

    const imageRes = useImageRes();
    const sizeByType: number | undefined = type ? imageRes[type] : undefined;

    return useMemo(() => {
        if (imageUrl) {
            return {
                cacheKey: imageUrl,
                url: imageUrl,
            } satisfies ImageRequest;
        }

        if (!id) {
            return undefined;
        }

        const targetServerId = args.serverId || serverId;
        let baseUrl: string | undefined;

        if (useRemoteUrl) {
            const server = getServerById(targetServerId);
            baseUrl = server?.remoteUrl || server?.url;
        }

        return (
            api.controller.getImageRequest({
                apiClientProps: { serverId: targetServerId },
                baseUrl,
                query: { id, itemType, size: size ?? sizeByType },
            }) || undefined
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        args.serverId,
        credential,
        id,
        imageUrl,
        itemType,
        serverId,
        size,
        sizeByType,
        useRemoteUrl,
    ]);
};

export function getItemImageRequest(args: UseItemImageUrlProps) {
    const { id, imageUrl, itemType, size, type, useRemoteUrl } = args;
    const authStore = useAuthStore.getState();
    const currentServerId = authStore.currentServer?.id;
    const serverId = (args.serverId || currentServerId) as string;

    const imageRes = useSettingsStore.getState().general.imageRes;
    const sizeByType: number | undefined = type ? imageRes[type] : undefined;

    if (imageUrl) {
        return {
            cacheKey: imageUrl,
            url: imageUrl,
        } satisfies ImageRequest;
    }

    if (!id) {
        return undefined;
    }

    let baseUrl: string | undefined;

    if (useRemoteUrl) {
        const server = getServerById(serverId);
        baseUrl = server?.remoteUrl || server?.url;
    }

    return (
        api.controller.getImageRequest({
            apiClientProps: { serverId },
            baseUrl,
            query: { id, itemType, size: size ?? sizeByType },
        }) || undefined
    );
}

export function getItemImageUrl(args: UseItemImageUrlProps) {
    const { id, imageUrl, itemType, size, type, useRemoteUrl } = args;
    const authStore = useAuthStore.getState();
    const currentServerId = authStore.currentServer?.id;
    const serverId = (args.serverId || currentServerId) as string;

    const imageRes = useSettingsStore.getState().general.imageRes;
    const sizeByType: number | undefined = type ? imageRes[type] : undefined;

    if (imageUrl) {
        return imageUrl;
    }

    if (!id) {
        return undefined;
    }

    let baseUrl: string | undefined;

    if (useRemoteUrl) {
        const server = getServerById(serverId);
        baseUrl = server?.remoteUrl || server?.url;
    }

    return (
        api.controller.getImageUrl({
            apiClientProps: { serverId },
            baseUrl,
            query: { id, itemType, size: size ?? sizeByType },
        }) || undefined
    );
}
