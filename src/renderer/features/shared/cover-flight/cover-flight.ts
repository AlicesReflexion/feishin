import styles from './cover-flight.module.css';
import { easing, FLIGHT_MS, progress } from './flight-motion';

import { borrowCover, type CoverLoan } from '/@/renderer/components/item-image/cover-playback';
import album from '/@/renderer/features/albums/routes/album-detail-route.module.css';
import page from '/@/renderer/features/shared/components/animated-page.module.css';
import {
    DETAIL_COVER_WIDTH,
    getDetailCoverSize,
} from '/@/renderer/features/shared/hooks/use-detail-cover-size';

// Carries the cover of a clicked album over to its place on the album page. The page itself is
// opened by the link, one frame after takeoff.

// When the pages may start to fade into each other
const REVEAL_MS = 250;
// How long the cover waits at its place for a page that is not there yet
const PAGE_WAIT_MS = 3000;
// And for the page to have its own artwork ready
const STILL_WAIT_MS = 150;
const SETTLE_MS = 150;
// The shadow of anything smaller would have to be blown up too far
const MIN_SHADOW_SIZE = 100;
// Drawn at less than half its size, the sharp still would shimmer
const SHARP_SCALE = 0.5;
const SHARP_FADE_MS = 100;

interface Flight {
    arrive: (cover: HTMLElement) => void;
    artwork: HTMLElement;
    cancel: () => void;
    // For one that never took off
    discard: () => void;
    // Whether it was built for the size the window has now
    fits: () => boolean;
    // Set once the page it goes to is the current one
    opened: boolean;
    takenOffAt?: number;
    takeOff: () => Promise<unknown>;
}

interface Place {
    height: number;
    left: number;
    radius: string;
    shadow: string;
    top: number;
    width: number;
}

let prepared: Flight | undefined;
let flight: Flight | undefined;
// Lets the click through that opens the page
let isOpening = false;
let lastPlace: undefined | { key: string; place: Place | undefined };

// Ref for the cover on the album page. PageStack may be rebuilding one in the background.
export function landingRef(cover: HTMLElement | null) {
    if (cover && !cover.closest('[inert]')) flight?.arrive(cover);
}

export function onPageChange() {
    dropPrepared();
    if (!flight) return;
    if (flight.opened) flight.cancel();
    flight.opened = true;
}

// For the page stack: how much longer the page underneath stays as it is
export const revealDelay = () =>
    flight?.takenOffAt === undefined
        ? 0
        : Math.max(0, flight.takenOffAt + REVEAL_MS - performance.now());

export function prepareFlight(stack: HTMLElement, target: EventTarget) {
    const artwork = findArtwork(findLink(target));
    dropPrepared();
    prepared = artwork && createFlight(stack, artwork);
    // The pointer may be let go elsewhere, or drag the link away. A click comes before the timeout.
    window.addEventListener('pointerup', dropUnclicked, { once: true });
    window.addEventListener('pointercancel', dropUnclicked, { once: true });
}

// Returns whether it took the click
export function startFlight(stack: HTMLElement, target: EventTarget) {
    if (isOpening) return false;
    const link = findLink(target);
    const artwork = findArtwork(link);
    // A second click on a cover that is about to leave
    if (flight && !flight.opened) return true;
    if (!link || !artwork) return false;
    if (prepared?.artwork !== artwork || !prepared.fits()) prepareFlight(stack, target);
    const next = prepared;
    if (!next) return false;
    prepared = undefined;
    flight?.cancel();
    flight = next;
    void next.takeOff().then(() => {
        if (flight !== next) return;
        if (!link.isConnected) {
            next.cancel();
            return;
        }
        isOpening = true;
        link.click();
        isOpening = false;
    });
    return true;
}

function createFlight(stack: HTMLElement, artwork: HTMLElement): Flight | undefined {
    const end = getPlace(stack);
    if (!end) return undefined;
    const { clientHeight: stackHeight, clientWidth: stackWidth } = stack;

    // The element on the album page has the same pose, because it hangs on the artwork's ID
    const pose = artwork.style.getPropertyValue('--album-pose');
    const { angle: endAngle, x: poseX, y: poseY } = readTransform(pose);

    const layer = element(styles.layer);
    const correction = element(styles.mover, layer);
    const moverX = element(styles.mover, correction);
    const moverY = element(styles.mover, moverX);
    const card = element(styles.card, moverY);
    const startShadow = element(styles.shadow, card);
    const endShadow = element(styles.shadow, card);
    const art = element(styles.art, card);
    Object.assign(card.style, {
        height: `${end.height}px`,
        left: `${end.left}px`,
        top: `${end.top}px`,
        width: `${end.width}px`,
    });
    endShadow.style.boxShadow = end.shadow;
    endShadow.style.borderRadius = end.radius;

    const css = getComputedStyle(artwork);
    const width = parseFloat(css.width);
    const scale = width / end.width;
    const unscaled = (value: string) =>
        value.replace(/([\d.]+)px/g, (_, px) => `${Number(px) / scale}px`);
    const radius = unscaled(css.borderTopLeftRadius);
    // Already drawn when the pointer goes down, like everything that costs time
    const drawStartShadow = () => {
        startShadow.style.borderRadius = radius;
        if (width >= MIN_SHADOW_SIZE) startShadow.style.boxShadow = unscaled(css.boxShadow);
    };
    drawStartShadow();
    art.style.borderRadius = radius;

    const still = artwork.cloneNode(true) as HTMLElement;
    still.removeAttribute('class');
    still.removeAttribute('style');
    still.querySelector('[data-cover-slot]')?.remove();
    art.append(still);
    stack.append(layer);
    const sharpStill = loadSharpStill(artwork);
    if (scale >= SHARP_SCALE) void sharpStill.then((image) => image && still.append(image));

    let loan: CoverLoan | undefined;
    let cover: HTMLElement | undefined;
    let onArrival: (() => void) | undefined;
    let offset = { x: 0, y: 0 };
    let settled: Promise<unknown> | undefined;
    let animations: Animation[] = [];
    let isOver = false;

    const watching = new AbortController();
    const resizing = new ResizeObserver(() => {
        if (!self.fits()) letGo();
    });

    const finish = (slot?: HTMLElement | null, isFading = false) => {
        isOver = true;
        watching.abort();
        resizing.disconnect();
        loan?.end(slot ?? undefined);
        artwork.style.visibility = '';
        if (cover) cover.style.visibility = '';
        if (isFading) void fadeOut().then(() => layer.remove());
        else layer.remove();
        if (flight === self) flight = undefined;
    };

    const fadeOut = () =>
        layer.animate({ opacity: 0 }, { duration: SETTLE_MS, fill: 'forwards' }).finished;

    // When the place it flies to has moved away: the page shows its cover there right away
    const letGo = () => {
        if (isOver) return;
        if (cover) finish(getSlot(cover), true);
        else self.cancel();
    };

    // The page may have put its cover somewhere slightly different. Returns whether it is off.
    const settle = () => {
        if (!cover || isOver) return false;
        const box = cover.getBoundingClientRect();
        const frame = stack.getBoundingClientRect();
        if (Math.abs(cover.offsetWidth - end.width) > 1) {
            letGo();
            return false;
        }
        const x = box.x + box.width / 2 - frame.x - (end.left + end.width / 2 + poseX);
        const y = box.y + box.height / 2 - frame.y - (end.top + end.height / 2 + poseY);
        const distance = Math.max(Math.abs(x - offset.x), Math.abs(y - offset.y));
        if (distance * devicePixelRatio <= 0.5) return false;
        offset = { x, y };
        const now = Number(animations[0]?.currentTime ?? 0);
        settled = correction.animate(
            { translate: `${x}px ${y}px` },
            {
                duration: Math.max(SETTLE_MS, FLIGHT_MS - now),
                easing: 'ease-in-out',
                fill: 'forwards',
            },
        ).finished;
        return true;
    };

    const land = async () => {
        if (!settled) {
            await Promise.race([
                new Promise<void>((resolve) => (onArrival = resolve)),
                sleep(PAGE_WAIT_MS),
            ]);
        }
        let last: typeof settled;
        do {
            last = settled;
            await last;
        } while (last !== settled || settle());
        if (isOver) return;
        if (!cover) {
            self.cancel();
            return;
        }
        const image = cover.querySelector('img');
        if (!loan?.video && still.querySelector('img')) {
            const decoded = image?.decode().then(
                () => true,
                () => false,
            );
            const isReady = await Promise.race([decoded, sleep(STILL_WAIT_MS)]);
            if (isOver) return;
            if (!isReady) {
                const remove = keepStill(still, cover, image);
                void decoded?.then((isDecoded) => isDecoded && remove());
            }
        }
        finish(getSlot(cover));
    };

    const self: Flight = {
        arrive: (next) => {
            if (isOver) return;
            cover = next;
            cover.style.visibility = 'hidden';
            // By then the page has its layout, and its cover can take the video
            settled = nextFrame().then(nextFrame);
            void settled.then(() => {
                settle();
                onArrival?.();
            });
        },
        artwork,
        cancel: () => {
            if (isOver) return;
            isOver = true;
            void fadeOut().then(() => finish(getSlot(artwork)));
        },
        discard: () => layer.remove(),
        fits: () => stack.clientWidth === stackWidth && stack.clientHeight === stackHeight,
        opened: false,
        takeOff: () => {
            const start = readTransform(css.transform);
            const box = artwork.getBoundingClientRect();
            const frame = stack.getBoundingClientRect();
            const x = box.x + box.width / 2 - frame.x - (end.left + end.width / 2);
            const y = box.y + box.height / 2 - frame.y - (end.top + end.height / 2);
            drawStartShadow();

            const animate = (node: Element, frames: PropertyIndexedKeyframes, timing = 'linear') =>
                node.animate(frames, { duration: FLIGHT_MS, easing: timing, fill: 'both' });
            animations = [
                animate(moverX, { translate: [`${x}px`, `${poseX}px`] }, easing.x),
                animate(moverY, { translate: [`0 ${y}px`, `0 ${poseY}px`] }, easing.y),
                animate(
                    card,
                    { rotate: [`${start.angle}deg`, `${endAngle}deg`], scale: [scale, 1] },
                    easing.scale,
                ),
                animate(startShadow, { opacity: [1, 0] }),
                animate(endShadow, { opacity: [0, 1] }),
                animate(art, { borderRadius: [radius, end.radius] }, easing.scale),
            ];
            if (scale < SHARP_SCALE) {
                void Promise.all([sharpStill, animations[0].ready]).then(([image]) => {
                    if (!image || isOver) return;
                    still.append(image);
                    const wait = sharpFrom(scale) - Number(animations[0].currentTime);
                    image.animate(
                        { opacity: [0, 1] },
                        { delay: Math.max(0, wait), duration: SHARP_FADE_MS, fill: 'both' },
                    );
                });
            }
            loan = borrowCover(getSlot(artwork), art);
            artwork.style.visibility = 'hidden';
            layer.dataset.flying = '';
            self.takenOffAt = performance.now();
            resizing.observe(stack);
            stack.addEventListener(
                'scroll',
                ({ target }) => {
                    if (cover && target instanceof Node && target.contains(cover)) letGo();
                },
                { capture: true, signal: watching.signal },
            );
            void Promise.all(animations.map((animation) => animation.finished)).then(land);
            return animations[0].ready;
        },
    };
    return self;
}

function dropPrepared() {
    prepared?.discard();
    prepared = undefined;
}

const dropUnclicked = () => setTimeout(dropPrepared);

function element(className: string, parent?: HTMLElement) {
    const node = document.createElement('div');
    node.className = className;
    parent?.append(node);
    return node;
}

const findLink = (target: EventTarget) =>
    target instanceof Element
        ? (target.closest<HTMLAnchorElement>('a[href*="/library/albums/"]') ?? undefined)
        : undefined;

// Blurred covers fade with their page instead, because growing one would thin out its blur
const findArtwork = (link: HTMLElement | undefined) => {
    const artwork = link?.querySelector<HTMLElement>('[style*="--album-pose"]');
    const isBlurred = [...(artwork?.querySelectorAll('img') ?? [])].some(
        (image) => getComputedStyle(image).filter !== 'none',
    );
    const canFly =
        'moveBefore' in Element.prototype &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return artwork && !isBlurred && canFly ? artwork : undefined;
};

const getSlot = (cover: HTMLElement) => cover.querySelector<HTMLElement>('[data-cover-slot]');

// Where the album page is going to put its cover. The empty copy of its layout is the only way to
// know before the page exists.
function findPlace(stack: HTMLElement): Place | undefined {
    const probe = element(styles.probe, stack);
    const layout = element(album.layout, element(page.animatedPage, probe));
    const scrollArea = element('', layout);
    scrollArea.style.cssText = 'flex: 1; min-height: 0';
    const spread = element(album.spread, scrollArea);
    const cover = element(album.cover, element(album.sleeve, element(album.notes, spread)));
    element(album.tracks, spread);
    const css = getComputedStyle(cover);
    const frame = stack.getBoundingClientRect();
    const { height, width, x, y } = cover.getBoundingClientRect();
    const place = {
        height,
        left: x - frame.x,
        radius: css.borderTopLeftRadius,
        shadow: css.boxShadow,
        top: y - frame.y,
        width,
    };
    probe.remove();
    // Narrow windows show no cover
    return width ? place : undefined;
}

function getPlace(stack: HTMLElement) {
    const key = [stack.clientWidth, stack.clientHeight, devicePixelRatio].join();
    if (lastPlace?.key !== key) lastPlace = { key, place: findPlace(stack) };
    return lastPlace.place;
}

// Covers the page's own image until that can be shown, for good if it never can
function keepStill(still: HTMLElement, cover: HTMLElement, image: HTMLImageElement | null) {
    const holder = element(styles.art, cover);
    holder.append(still);
    const remove = () => holder.remove();
    image?.addEventListener('load', () => void image.decode().then(remove, () => undefined));
    return remove;
}

// The still the album page is going to load, for a cover that is not hidden by its video anyway
async function loadSharpStill(artwork: HTMLElement) {
    const small = artwork.querySelector('img');
    if (!small || artwork.querySelector('[data-playing]')) return undefined;
    const size = getDetailCoverSize(DETAIL_COVER_WIDTH);
    // Without a size the server sends the original
    const url = small.src.replace(/&size=\d+/, size ? `&size=${size}` : '');
    if (url === small.src) return undefined;
    const image = new Image();
    image.src = url;
    return image.decode().then(
        () => image,
        () => undefined,
    );
}

const nextFrame = () => new Promise<unknown>((resolve) => requestAnimationFrame(resolve));

function readTransform(transform: string) {
    const { a, b, e, f } = new DOMMatrix(transform);
    return { angle: (Math.atan2(b, a) * 180) / Math.PI, x: e, y: f };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// When a flight that starts at this scale is big enough for the sharp still
function sharpFrom(scale: number) {
    let ms = 0;
    while (ms < FLIGHT_MS && scale + (1 - scale) * progress('scale', ms) < SHARP_SCALE) ms += 10;
    return ms;
}
