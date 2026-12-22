import clsx from 'clsx';
import {
    ForwardedRef,
    forwardRef,
    HTMLAttributes,
    type ImgHTMLAttributes,
    memo,
    ReactNode,
    useEffect,
    useMemo,
    useState,
} from 'react';

import styles from './image.module.css';
import { useNativeImage } from './use-native-image';

import { AppIcon, Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { useDebouncedValue } from '/@/shared/hooks/use-debounced-value';
import { useInViewport } from '/@/shared/hooks/use-in-viewport';
import { ImageRequest } from '/@/shared/types/domain-types';

// Keys of images loaded this session, so remounts skip the viewport / debounce wait. Bounded
// (FIFO, Set keeps insertion order) so long sessions cannot grow it without limit.
const MAX_LOADED_IMAGE_CACHE_KEYS = 2000;
const loadedImageCacheKeys = new Set<string>();

const rememberLoadedImage = (cacheKey: string) => {
    loadedImageCacheKeys.delete(cacheKey);
    loadedImageCacheKeys.add(cacheKey);

    if (loadedImageCacheKeys.size > MAX_LOADED_IMAGE_CACHE_KEYS) {
        loadedImageCacheKeys.delete(loadedImageCacheKeys.values().next().value as string);
    }
};

export interface ImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
    containerClassName?: string;
    enableAnimation?: boolean;
    enableDebounce?: boolean;
    enableViewport?: boolean;
    fetchPriority?: 'auto' | 'high' | 'low';
    hashUrl?: null | string;
    imageContainerProps?: Omit<ImageContainerProps, 'children'>;
    imageRequest?: ImageRequest;
    includeLoader?: boolean;
    includeUnloader?: boolean;
    isExplicit?: boolean;
    overlay?: ReactNode;
    src: string | undefined;
    unloaderIcon?: keyof typeof AppIcon;
}

interface ImageContainerProps extends HTMLAttributes<HTMLDivElement> {
    children: ReactNode;
    hashUrl?: null | string;
    isExplicit?: boolean;
}

interface ImageLoaderProps {
    className?: string;
}

interface ImageUnloaderProps {
    className?: string;
    icon?: keyof typeof AppIcon;
}

export const FALLBACK_SVG =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMDAiIGhlaWdodD0iMzAwIj48ZmlsdGVyIGlkPSJhIiB4PSIwIiB5PSIwIj48ZmVUdXJidWxlbmNlIHR5cGU9ImZyYWN0YWxOb2lzZSIgYmFzZUZyZXF1ZW5jeT0iLjc1IiBzdGl0Y2hUaWxlcz0ic3RpdGNoIi8+PGZlQ29sb3JNYXRyaXggdHlwZT0ic2F0dXJhdGUiIHZhbHVlcz0iMCIvPjwvZmlsdGVyPjxwYXRoIGZpbHRlcj0idXJsKCNhKSIgb3BhY2l0eT0iLjA1IiBkPSJNMCAwaDMwMHYzMDBIMHoiLz48L3N2Zz4=';

export function BaseImage({
    className,
    containerClassName,
    enableAnimation = false,
    enableDebounce = false,
    enableViewport = true,
    fetchPriority = 'auto',
    hashUrl,
    imageContainerProps,
    imageRequest,
    includeLoader = true,
    includeUnloader = true,
    isExplicit = false,
    onError,
    onLoad,
    overlay,
    src,
    unloaderIcon = 'emptyImage',
    ...props
}: ImageProps) {
    const viewport = useInViewport<HTMLDivElement>(!enableViewport);
    // An eager still can have an overlay that should only play while visible.
    const ref = enableViewport || overlay ? viewport.ref : undefined;
    const { className: containerPropsClassName, ...restContainerProps } = imageContainerProps || {};

    const rawImageRequest = useMemo(
        () => imageRequest ?? (src ? { cacheKey: src, url: src } : undefined),
        [imageRequest, src],
    );
    const isInSessionCache = Boolean(
        rawImageRequest?.cacheKey && loadedImageCacheKeys.has(rawImageRequest.cacheKey),
    );
    const [debouncedImageRequest] = useDebouncedValue(rawImageRequest, 100, {
        waitForInitial: true,
    });
    const effectiveImageRequest =
        isInSessionCache || !enableDebounce ? rawImageRequest : debouncedImageRequest;

    const [hasLoadedInInstance, setHasLoadedInInstance] = useState(false);

    useEffect(() => {
        setHasLoadedInInstance(false);
    }, [effectiveImageRequest?.cacheKey]);

    const shouldLoadImage = Boolean(
        effectiveImageRequest &&
        (!enableViewport || isInSessionCache || viewport.inViewport || hasLoadedInInstance),
    );

    // Only requests that need custom headers (e.g. Jellyfin auth) go through fetch() + blob URL.
    // Everything else binds the URL directly, so Blink's HTTP and decoded image caches serve
    // repeat views (e.g. scrolling back in a virtualized list) without a blob or a skeleton.
    const needsNativeFetch = Boolean(
        effectiveImageRequest &&
        (effectiveImageRequest.credentials ||
            Object.keys(effectiveImageRequest.headers ?? {}).length > 0),
    );

    const nativeImage = useNativeImage({
        enabled: shouldLoadImage && needsNativeFetch,
        fetchPriority,
        onFetchError: src
            ? () => {
                  (onError as ((event: undefined) => void) | undefined)?.(undefined);
              }
            : undefined,
        request: needsNativeFetch ? effectiveImageRequest : undefined,
    });

    // Tracked by URL, not cacheKey: the cacheKey omits credentials, so a rotated credential
    // (new URL, same key) must retry instead of staying in the failed state
    const [directErrorUrl, setDirectErrorUrl] = useState<null | string>(null);
    const isDirectError = directErrorUrl !== null && directErrorUrl === effectiveImageRequest?.url;

    const displaySrc = needsNativeFetch
        ? nativeImage.displaySrc
        : shouldLoadImage && !isDirectError
          ? effectiveImageRequest?.url
          : undefined;
    const isError = needsNativeFetch ? nativeImage.isError : isDirectError;

    const handleLoad: ImgHTMLAttributes<HTMLImageElement>['onLoad'] = (event) => {
        if (!needsNativeFetch && effectiveImageRequest?.cacheKey) {
            rememberLoadedImage(effectiveImageRequest.cacheKey);
            setHasLoadedInInstance(true);
            setDirectErrorUrl(null);
        }
        onLoad?.(event);
    };

    const handleError: ImgHTMLAttributes<HTMLImageElement>['onError'] = (event) => {
        if (!needsNativeFetch && effectiveImageRequest?.url) {
            setDirectErrorUrl(effectiveImageRequest.url);
        }
        onError?.(event);
    };

    useEffect(() => {
        if (!nativeImage.isLoaded || !effectiveImageRequest?.cacheKey) {
            return;
        }

        rememberLoadedImage(effectiveImageRequest.cacheKey);
        setHasLoadedInInstance(true);
    }, [effectiveImageRequest?.cacheKey, nativeImage.isLoaded]);

    return (
        <ImageContainer
            className={clsx(containerClassName, containerPropsClassName)}
            {...restContainerProps}
            hashUrl={hashUrl}
            isExplicit={isExplicit}
            ref={ref}
        >
            {displaySrc ? (
                <img
                    className={clsx(styles.image, className, {
                        [styles.animated]: enableAnimation || Boolean(hashUrl),
                    })}
                    decoding="async"
                    fetchPriority={fetchPriority}
                    onError={handleError}
                    onLoad={handleLoad}
                    src={displaySrc}
                    {...props}
                />
            ) : !src ? (
                <ImageUnloader className={className} icon={unloaderIcon} />
            ) : isError ? (
                includeUnloader ? (
                    <ImageUnloader className={className} icon={unloaderIcon} />
                ) : null
            ) : hashUrl ? null : includeLoader ? (
                <ImageLoader className={className} />
            ) : null}
            {viewport.inViewport && overlay}
        </ImageContainer>
    );
}

export const Image = memo(BaseImage);

const ImageContainer = forwardRef(
    (
        { children, className, hashUrl, isExplicit, ...props }: ImageContainerProps,
        ref: ForwardedRef<HTMLDivElement>,
    ) => {
        return (
            <div
                className={clsx(styles.imageContainer, className, {
                    [styles.censored]: isExplicit,
                })}
                ref={ref}
                {...props}
            >
                {hashUrl && (
                    <div
                        aria-hidden
                        className={styles.hash}
                        style={{ backgroundImage: `url(${hashUrl})` }}
                    />
                )}
                {children}
            </div>
        );
    },
);

export function ImageLoader({ className }: ImageLoaderProps) {
    return (
        <Skeleton
            className={clsx(styles.skeleton, styles.loader, className)}
            containerClassName={styles.skeletonContainer}
        />
    );
}

export function ImageUnloader({ className, icon = 'emptyImage' }: ImageUnloaderProps) {
    return (
        <div className={clsx(styles.unloader, className)}>
            <Icon color="default" icon={icon} size="25%" />
        </div>
    );
}
