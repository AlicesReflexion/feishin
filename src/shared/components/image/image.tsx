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
    useRef,
    useState,
} from 'react';

import { imageQueue } from './image-queue';
import styles from './image.module.css';

import { AppIcon, Icon } from '/@/shared/components/icon/icon';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { useDebouncedValue } from '/@/shared/hooks/use-debounced-value';
import { useInViewport } from '/@/shared/hooks/use-in-viewport';
import { useMergedRef } from '/@/shared/hooks/use-merged-ref';
import { ImageRequest } from '/@/shared/types/domain-types';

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
    // Load it while it is off screen too, once a scroll is over and after all that is on screen
    loadAhead?: boolean;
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
    loadAhead = false,
    onError,
    onLoad,
    overlay,
    src,
    unloaderIcon = 'emptyImage',
    ...props
}: ImageProps) {
    const viewport = useInViewport<HTMLDivElement>(!enableViewport);
    // An eager still can have an overlay that should only play while visible.
    const viewportRef = enableViewport || overlay ? viewport.ref : undefined;
    const { className: containerPropsClassName, ...restContainerProps } = imageContainerProps || {};

    const rawImageRequest = useMemo(
        () => imageRequest ?? (src ? { cacheKey: src, url: src } : undefined),
        [imageRequest, src],
    );
    const isInSessionCache = !!rawImageRequest && imageQueue.isLoaded(rawImageRequest.url);
    const [debouncedImageRequest] = useDebouncedValue(rawImageRequest, 100, {
        waitForInitial: true,
    });
    const effectiveImageRequest =
        isInSessionCache || !enableDebounce ? rawImageRequest : debouncedImageRequest;

    const [hasLoadedInInstance, setHasLoadedInInstance] = useState(false);

    useEffect(() => {
        setHasLoadedInInstance(false);
    }, [effectiveImageRequest?.url]);

    const shouldLoadImage = Boolean(
        effectiveImageRequest &&
        (!enableViewport ||
            loadAhead ||
            isInSessionCache ||
            viewport.inViewport ||
            hasLoadedInInstance),
    );

    // Whatever a page is about goes straight ahead, everything else gets in line
    const isQueued =
        fetchPriority !== 'high' &&
        !!effectiveImageRequest &&
        !imageQueue.isLoaded(effectiveImageRequest.url) &&
        /^https?:/.test(effectiveImageRequest.url);
    const containerRef = useRef<HTMLDivElement>(null);
    const [startedUrl, setStartedUrl] = useState<string>();
    const isAhead = loadAhead && !viewport.inViewport;
    const isStarted = !isQueued || startedUrl === effectiveImageRequest?.url;

    useEffect(() => {
        if (!shouldLoadImage || isStarted || !effectiveImageRequest) return undefined;
        return imageQueue.request(effectiveImageRequest.url, {
            // PageStack makes every page inert except the current one
            isActive: () =>
                !!containerRef.current?.isConnected && !containerRef.current.closest('[inert]'),
            isAhead,
            onStart: () => setStartedUrl(effectiveImageRequest.url),
        });
    }, [effectiveImageRequest, isAhead, isStarted, shouldLoadImage]);

    const ref = useMergedRef(containerRef, viewportRef);

    // Tracked by URL, not cacheKey: the cacheKey omits credentials, so a rotated credential
    // (new URL, same key) must retry instead of staying in the failed state
    const [directErrorUrl, setDirectErrorUrl] = useState<null | string>(null);
    const isDirectError = directErrorUrl !== null && directErrorUrl === effectiveImageRequest?.url;

    // Bound directly, so Blink's HTTP and decoded image caches serve repeat views (e.g. scrolling
    // back in a virtualized list) without a skeleton
    const displaySrc =
        shouldLoadImage && isStarted && !isDirectError ? effectiveImageRequest?.url : undefined;

    const handleLoad: ImgHTMLAttributes<HTMLImageElement>['onLoad'] = (event) => {
        if (effectiveImageRequest) {
            imageQueue.remember(effectiveImageRequest.url);
            setHasLoadedInInstance(true);
            setDirectErrorUrl(null);
        }
        onLoad?.(event);
    };

    const handleError: ImgHTMLAttributes<HTMLImageElement>['onError'] = (event) => {
        if (effectiveImageRequest?.url) {
            setDirectErrorUrl(effectiveImageRequest.url);
        }
        onError?.(event);
    };

    return (
        <ImageContainer
            className={clsx(containerClassName, containerPropsClassName)}
            {...restContainerProps}
            // For a flight that takes off before there is an image to look at
            data-waiting-for={isStarted ? undefined : effectiveImageRequest?.url}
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
            ) : isDirectError ? (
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
                data-censored={isExplicit || undefined}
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
