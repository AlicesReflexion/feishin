import styles from './cover-flight.module.css';
import { easing, progress } from './flight-motion';

import { borrowCover, type CoverLoan } from '/@/renderer/components/item-image/cover-playback';
import {
    DETAIL_COVER_WIDTH,
    getDetailCoverSize,
} from '/@/renderer/features/shared/hooks/use-detail-cover-size';

// One cover on its way between a tile and the album page. It can turn around at any time.

// How long the cover waits at its place for a page that is not there yet
const PAGE_WAIT_MS = 3000;
// And for the page to have its own artwork ready
const STILL_WAIT_MS = 150;
const SETTLE_MS = 150;
// Together with the page, see page-stack.module.css
const FADE_MS = 300;
// The shadow of anything smaller would have to be blown up too far
const MIN_SHADOW_SIZE = 100;
// Drawn at less than half its size, the sharp still would shimmer
const SHARP_SCALE = 0.5;
const SHARP_FADE_MS = 100;

export interface Flight {
    // The album page has rendered its cover
    arrive: (cover: HTMLElement) => void;
    cancel: () => void;
    // For one that never took off
    discard: () => void;
    // The two covers it can come down on, as far as they exist
    ends: () => (HTMLElement | undefined)[];
    fadeAway: () => void;
    // Whether it was built for the size the window has now
    fits: () => boolean;
    // Turns around if it is on its way to the other end
    headFor: (end: HTMLElement) => void;
    // Ends it on the spot, with a short fade unless another one takes over
    land: (isCaught?: boolean) => void;
    // Where the card is right now
    pose: () => Pose;
    takenOffAt?: number;
    takeOff: (from?: Pose) => Promise<unknown>;
    target: () => HTMLElement | undefined;
    tile: HTMLElement;
}

// The cover on the album page without its pose, from the top left of the stack
export interface Place {
    height: number;
    left: number;
    radius: string;
    shadow: string;
    top: number;
    width: number;
}

interface FlightOptions {
    duration: number;
    // Only known from the start on the way back
    from: HTMLElement;
    onEnd: (flight: Flight) => void;
    place: Place;
    stack: HTMLElement;
    to?: HTMLElement;
}

interface Pose {
    angle: number;
    scale: number;
    // The center, from the top left of the stack
    x: number;
    y: number;
}

export function createFlight(options: FlightOptions): Flight {
    const { duration, from, onEnd, place, stack } = options;
    let { to } = options;
    const isBack = !!to;
    const tile = to ?? from;
    const { clientHeight: stackHeight, clientWidth: stackWidth } = stack;
    const center = { x: place.left + place.width / 2, y: place.top + place.height / 2 };

    const layer = element(styles.layer);
    const correction = element(styles.mover, layer);
    const moverX = element(styles.mover, correction);
    const moverY = element(styles.mover, moverX);
    const card = element(styles.card, moverY);
    const tileShadow = element(styles.shadow, card);
    const pageShadow = element(styles.shadow, card);
    const art = element(styles.art, card);
    Object.assign(card.style, {
        height: `${place.height}px`,
        left: `${place.left}px`,
        top: `${place.top}px`,
        width: `${place.width}px`,
    });

    const centerOf = (node: HTMLElement) => {
        const box = node.getBoundingClientRect();
        const frame = stack.getBoundingClientRect();
        return { x: box.x + box.width / 2 - frame.x, y: box.y + box.height / 2 - frame.y };
    };

    const css = getComputedStyle(tile);
    const tileWidth = parseFloat(css.width);
    const tileScale = tileWidth / place.width;
    const unscaled = (value: string) =>
        value.replace(/([\d.]+)px/g, (_, px) => `${Number(px) / tileScale}px`);
    const tileRadius = unscaled(css.borderTopLeftRadius);
    const tilePose = (): Pose => ({
        ...centerOf(tile),
        angle: readTransform(css.transform).angle,
        scale: tileScale,
    });

    // The cover on the album page has the same pose, because it hangs on the artwork's ID
    const {
        angle,
        x: poseX,
        y: poseY,
    } = readTransform(tile.style.getPropertyValue('--album-pose'));
    const pagePose: Pose = { angle, scale: 1, x: center.x + poseX, y: center.y + poseY };

    // Already drawn when the pointer goes down, like everything that costs time
    const drawTileShadow = () => {
        if (tileWidth >= MIN_SHADOW_SIZE) tileShadow.style.boxShadow = unscaled(css.boxShadow);
    };
    drawTileShadow();
    tileShadow.style.borderRadius = tileRadius;
    pageShadow.style.boxShadow = place.shadow;
    pageShadow.style.borderRadius = place.radius;
    art.style.borderRadius = isBack ? place.radius : tileRadius;

    const still = from.cloneNode(true) as HTMLElement;
    still.removeAttribute('class');
    still.removeAttribute('style');
    getSlot(still)?.remove();
    art.append(still);
    stack.append(layer);
    const sharpStill = isBack ? Promise.resolve(undefined) : loadSharpStill(from);
    if (tileScale >= SHARP_SCALE) void sharpStill.then((image) => image && still.append(image));

    let start: Pose;
    let end: Pose;
    // What the tile looked like at takeoff
    let tileTransform = '';
    let tileBoxShadow = '';
    let isReturning = false;
    let isOver = false;
    // Changes with every turn, for whatever was waiting for the old direction
    let leg = 0;
    let animations: Animation[] = [];
    let loan: CoverLoan | undefined;
    let onArrival: (() => void) | undefined;
    let offset = { x: 0, y: 0 };
    let settled: Promise<unknown> | undefined;

    const target = () => (isReturning ? from : to);
    const elapsed = () => Number(animations[0]?.currentTime ?? 0);

    const watching = new AbortController();
    const resizing = new ResizeObserver(() => {
        if (!self.fits()) self.land();
    });

    const finish = (slot?: HTMLElement | null) => {
        isOver = true;
        watching.abort();
        resizing.disconnect();
        loan?.end(slot ?? undefined);
        show(from);
        if (to) show(to);
        onEnd(self);
    };

    const fadeOut = (ms: number) =>
        layer.animate({ opacity: 0 }, { duration: ms, fill: 'forwards' }).finished;

    // The end it is heading for may be somewhere slightly different. Returns whether it is off.
    const settle = () => {
        const goal = target();
        if (!goal || isOver) return false;
        const planned = isReturning ? start : end;
        if (Math.abs(goal.offsetWidth - planned.scale * place.width) > 1) {
            self.land();
            return false;
        }
        const actual = centerOf(goal);
        const x = actual.x - planned.x;
        const y = actual.y - planned.y;
        const distance = Math.max(Math.abs(x - offset.x), Math.abs(y - offset.y));
        if (distance * devicePixelRatio <= 0.5) return false;
        offset = { x, y };
        const remaining = isReturning ? elapsed() : duration - elapsed();
        settled = correction.animate(
            { translate: `${x}px ${y}px` },
            {
                duration: Math.max(SETTLE_MS, remaining),
                easing: 'ease-in-out',
                fill: 'forwards',
            },
        ).finished;
        return true;
    };

    const touchDown = async () => {
        const current = leg;
        const isStale = () => isOver || leg !== current;
        if (!target()) {
            await Promise.race([
                new Promise<void>((resolve) => (onArrival = resolve)),
                sleep(PAGE_WAIT_MS),
            ]);
        }
        let last: typeof settled;
        do {
            last = settled;
            await last;
            if (isStale()) return;
        } while (last !== settled || settle());
        if (isStale()) return;
        const goal = target();
        if (!goal) {
            self.cancel();
            return;
        }
        const image = goal.querySelector('img');
        if (!loan?.video && still.querySelector('img')) {
            const decoded = image?.decode().then(
                () => true,
                () => false,
            );
            const isReady = await Promise.race([decoded, sleep(STILL_WAIT_MS)]);
            if (isStale()) return;
            if (!isReady) {
                const remove = keepStill(still, goal, image);
                void decoded?.then((isDecoded) => isDecoded && remove());
            }
        }
        finish(getSlot(goal));
        layer.remove();
    };

    const followLeg = () => {
        const current = ++leg;
        void Promise.all(animations.map((animation) => animation.finished)).then(() => {
            if (leg === current && !isOver) void touchDown();
        });
    };

    const self: Flight = {
        arrive: (cover) => {
            if (isOver || to) return;
            to = cover;
            hide(cover);
            // By then the page has its layout, and its cover can take the video
            settled = nextFrame().then(nextFrame);
            void settled.then(() => {
                settle();
                onArrival?.();
            });
        },
        cancel: () => {
            if (isOver) return;
            isOver = true;
            void fadeOut(SETTLE_MS).then(() => {
                finish(getSlot(from));
                layer.remove();
            });
        },
        discard: () => layer.remove(),
        ends: () => [from, to],
        fadeAway: () => {
            void fadeOut(FADE_MS).then(() => {
                if (!isOver) finish(getSlot(target() ?? from));
                layer.remove();
            });
        },
        fits: () => stack.clientWidth === stackWidth && stack.clientHeight === stackHeight,
        headFor: (goal) => {
            if (isOver || goal === target()) return;
            isReturning = goal === from;
            if (!isBack && isReturning) holdStill(tile, tileTransform, tileBoxShadow);
            // Playing backwards from the very start would begin at the far end
            if (elapsed() <= 0) {
                self.land();
                return;
            }
            animations.forEach((animation) => {
                animation.updatePlaybackRate(isReturning ? -1 : 1);
                animation.play();
            });
            settle();
            followLeg();
        },
        land: (isCaught) => {
            if (isOver) return;
            const goal = target();
            if (!goal) {
                self.cancel();
                return;
            }
            // The page shows its cover right away, and the card fades out over it
            finish(getSlot(goal));
            if (isCaught) layer.remove();
            else void fadeOut(SETTLE_MS).then(() => layer.remove());
        },
        pose: () => {
            const { rotate, scale } = getComputedStyle(card);
            return { ...centerOf(card), angle: parseFloat(rotate) || 0, scale: Number(scale) || 1 };
        },
        takeOff: (caught) => {
            start = caught ?? (isBack ? pagePose : tilePose());
            end = isBack ? tilePose() : pagePose;
            const { boxShadow, transform } = css;
            tileTransform = transform;
            tileBoxShadow = boxShadow;
            drawTileShadow();

            const animate = (node: Element, frames: PropertyIndexedKeyframes, timing = 'linear') =>
                node.animate(frames, { duration, easing: timing, fill: 'both' });
            const [radius, endRadius] = isBack
                ? [place.radius, tileRadius]
                : [tileRadius, place.radius];
            const x = [start, end].map((pose) => `${pose.x - center.x}px`);
            const y = [start, end].map((pose) => `0 ${pose.y - center.y}px`);
            animations = [
                animate(moverX, { translate: x }, easing.x),
                animate(moverY, { translate: y }, easing.y),
                animate(
                    card,
                    {
                        rotate: [`${start.angle}deg`, `${end.angle}deg`],
                        scale: [start.scale, end.scale],
                    },
                    easing.scale,
                ),
                animate(tileShadow, { opacity: isBack ? [0, 1] : [1, 0] }),
                animate(pageShadow, { opacity: isBack ? [1, 0] : [0, 1] }),
                animate(art, { borderRadius: [radius, endRadius] }, easing.scale),
            ];
            if (tileScale < SHARP_SCALE) {
                void Promise.all([sharpStill, animations[0].ready]).then(([image]) => {
                    if (!image || isOver) return;
                    still.append(image);
                    const wait = sharpFrom(start.scale, duration) - elapsed();
                    image.animate(
                        { opacity: [0, 1] },
                        { delay: Math.max(0, wait), duration: SHARP_FADE_MS, fill: 'both' },
                    );
                });
            }
            loan = borrowCover(getSlot(from), art);
            hide(from);
            if (to) {
                holdStill(tile, transform, boxShadow);
                hide(to);
            }
            layer.dataset.flying = '';
            self.takenOffAt = performance.now();
            resizing.observe(stack);
            stack.addEventListener(
                'scroll',
                ({ target: scroller }) => {
                    const goal = target();
                    if (goal && scroller instanceof Node && scroller.contains(goal)) self.land();
                },
                { capture: true, signal: watching.signal },
            );
            followLeg();
            return animations[0].ready;
        },
        target,
        tile,
    };
    return self;
}

export function element(className: string, parent?: HTMLElement) {
    const node = document.createElement('div');
    node.className = className;
    parent?.append(node);
    return node;
}

// Where a cover on the album page is, or its stand-in without a pose
export function measurePlace(cover: HTMLElement, stack: HTMLElement): Place {
    const { borderTopLeftRadius, boxShadow, height, transform, width } = getComputedStyle(cover);
    const frame = stack.getBoundingClientRect();
    const box = cover.getBoundingClientRect();
    const { x, y } = readTransform(transform);
    const [w, h] = [parseFloat(width), parseFloat(height)];
    return {
        height: h,
        left: box.x + (box.width - w) / 2 - x - frame.x,
        radius: borderTopLeftRadius,
        shadow: boxShadow,
        top: box.y + (box.height - h) / 2 - y - frame.y,
        width: w,
    };
}

const getSlot = (cover: HTMLElement) => cover.querySelector<HTMLElement>('[data-cover-slot]');

const hide = (cover: HTMLElement) => (cover.style.visibility = 'hidden');

// Keeps the pointer from lifting the tile before the cover is back on it. It moves on from there
// once it is shown.
const holdStill = (tile: HTMLElement, transform: string, boxShadow: string) =>
    Object.assign(tile.style, { boxShadow, transform, transition: 'none' });

const show = (cover: HTMLElement) =>
    Object.assign(cover.style, { boxShadow: '', transform: '', transition: '', visibility: '' });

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
function sharpFrom(scale: number, duration: number) {
    let ms = 0;
    while (ms < duration && scale + (1 - scale) * progress('scale', ms) < SHARP_SCALE) ms += 10;
    return ms;
}
