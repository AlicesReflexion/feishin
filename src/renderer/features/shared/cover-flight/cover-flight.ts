import styles from './cover-flight.module.css';
import { easing, FLIGHT_MS } from './flight-motion';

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

interface Flight {
    arrive: (cover: HTMLElement) => void;
    artwork: HTMLElement;
    cancel: () => void;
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

// Ref for the cover on the album page. PageStack may be rebuilding one in the background.
export function landingRef(cover: HTMLElement | null) {
    if (cover && !cover.closest('[inert]')) flight?.arrive(cover);
}

export function onPageChange() {
    prepared = discard(prepared);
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
    discard(prepared);
    prepared = artwork && createFlight(stack, artwork);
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

// The still the album page is going to load, on top of the small one
async function addSharpStill(artwork: HTMLElement, still: HTMLElement) {
    const small = artwork.querySelector('img');
    const size = getDetailCoverSize(DETAIL_COVER_WIDTH);
    const url = small?.src.replace(/([?&]size=)\d+/, `$1${size}`);
    if (!small || !url || url === small.src || !size) return;
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => image.remove());
    if (image.complete && image.naturalWidth) still.append(image);
}

function createFlight(stack: HTMLElement, artwork: HTMLElement): Flight | undefined {
    const end = findPlace(stack);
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

    const still = artwork.cloneNode(true) as HTMLElement;
    still.removeAttribute('class');
    still.removeAttribute('style');
    still.querySelector('[data-cover-slot]')?.remove();
    art.append(still);
    void addSharpStill(artwork, still);
    stack.append(layer);

    let loan: CoverLoan | undefined;
    let cover: HTMLElement | undefined;
    let onArrival: (() => void) | undefined;
    let settled: Promise<unknown> | undefined;
    let animations: Animation[] = [];
    let isOver = false;

    const finish = (slot?: HTMLElement | null) => {
        isOver = true;
        loan?.end(slot ?? undefined);
        artwork.style.visibility = '';
        if (cover) cover.style.visibility = '';
        layer.remove();
        if (flight === self) flight = undefined;
    };

    // The page may have put its cover somewhere slightly different
    const settle = () => {
        if (!cover) return;
        const box = cover.getBoundingClientRect();
        const frame = stack.getBoundingClientRect();
        const x = box.x + box.width / 2 - frame.x - (end.left + end.width / 2 + poseX);
        const y = box.y + box.height / 2 - frame.y - (end.top + end.height / 2 + poseY);
        if (!box.width || Math.max(Math.abs(x), Math.abs(y)) * devicePixelRatio <= 0.5) return;
        const now = Number(animations[0]?.currentTime ?? 0);
        settled = correction.animate(
            { translate: `${x}px ${y}px` },
            {
                duration: Math.max(SETTLE_MS, FLIGHT_MS - now),
                easing: 'ease-in-out',
                fill: 'forwards',
            },
        ).finished;
    };

    const land = async () => {
        if (!cover) {
            await Promise.race([
                new Promise<void>((resolve) => (onArrival = resolve)),
                sleep(PAGE_WAIT_MS),
            ]);
        }
        await settled;
        if (isOver) return;
        if (!cover) {
            self.cancel();
            return;
        }
        const image = cover.querySelector('img');
        if (!loan?.video && image) {
            await Promise.race([image.decode().catch(() => undefined), sleep(STILL_WAIT_MS)]);
            if (isOver) return;
            if (!image.complete) keepStill(still, cover, image);
        }
        finish(cover.querySelector<HTMLElement>('[data-cover-slot]'));
    };

    const self: Flight = {
        arrive: (next) => {
            if (isOver) return;
            cover = next;
            cover.style.visibility = 'hidden';
            // Layout is final once the page has rendered everything it has
            requestAnimationFrame(settle);
            onArrival?.();
        },
        artwork,
        cancel: () => {
            if (isOver) return;
            isOver = true;
            const fade = layer.animate({ opacity: 0 }, { duration: SETTLE_MS, fill: 'forwards' });
            void fade.finished.then(() =>
                finish(artwork.querySelector<HTMLElement>('[data-cover-slot]')),
            );
        },
        fits: () => stack.clientWidth === stackWidth && stack.clientHeight === stackHeight,
        opened: false,
        takeOff: () => {
            const css = getComputedStyle(artwork);
            const start = readTransform(css.transform);
            const width = parseFloat(css.width);
            const scale = width / end.width;
            const box = artwork.getBoundingClientRect();
            const frame = stack.getBoundingClientRect();
            const x = box.x + box.width / 2 - frame.x - (end.left + end.width / 2);
            const y = box.y + box.height / 2 - frame.y - (end.top + end.height / 2);

            const unscaled = (value: string) =>
                value.replace(/([\d.]+)px/g, (_, px) => `${Number(px) / scale}px`);
            const radius = unscaled(css.borderTopLeftRadius);
            startShadow.style.borderRadius = radius;
            if (width >= MIN_SHADOW_SIZE) startShadow.style.boxShadow = unscaled(css.boxShadow);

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
            loan = borrowCover(artwork.querySelector<HTMLElement>('[data-cover-slot]'), art);
            artwork.style.visibility = 'hidden';
            layer.dataset.flying = '';
            self.takenOffAt = performance.now();
            void Promise.all(animations.map((animation) => animation.finished)).then(land);
            return animations[0].ready;
        },
    };
    return self;
}

function discard(unused: Flight | undefined) {
    unused?.cancel();
    return undefined;
}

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

// Covers the page's own image until that has loaded
function keepStill(still: HTMLElement, cover: HTMLElement, image: HTMLImageElement) {
    const holder = element(styles.art, cover);
    holder.append(still);
    const remove = () => holder.remove();
    image.addEventListener('load', () => void image.decode().then(remove, remove), { once: true });
    image.addEventListener('error', remove, { once: true });
}

function readTransform(transform: string) {
    const { a, b, e, f } = new DOMMatrix(transform);
    return { angle: (Math.atan2(b, a) * 180) / Math.PI, x: e, y: f };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
