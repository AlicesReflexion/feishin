import styles from './cover-flight.module.css';
import { createMotion, FLIGHT_MS, type Motion } from './flight-motion';

import { getCoverTier } from '/@/renderer/api/subsonic/subsonic-image-request';
import { borrowCover, type CoverLoan } from '/@/renderer/components/item-image/cover-playback';
import {
    DETAIL_COVER_WIDTH,
    getDetailCoverSize,
    PORTRAIT_WIDTH,
} from '/@/renderer/features/shared/hooks/use-detail-cover-size';
import { imageQueue } from '/@/shared/components/image/image-queue';

// One cover on its way between a tile and the page of its album, or the portrait of an artist. It can
// turn around at any time. Others can follow it, and then do as it does.

// How long the cover waits at its place for a page that is not there yet
const PAGE_WAIT_MS = 3000;
// And for the page to have its own artwork ready
const STILL_WAIT_MS = 150;
const SETTLE_MS = 150;
// Together with the page, see page-stack.module.css
const FADE_MS = 200;
// The shadow of anything smaller would have to be blown up too far
const MIN_SHADOW_SIZE = 100;
// Drawn at less than half its size, the sharp still would shimmer
const SHARP_SCALE = 0.5;
const SHARP_FADE_MS = 100;
// The part of a flight in which a video gives way to the still of a tile that shows no video
const VIDEO_FADE = [0.5, 0.9];
// Longest wait for a frame of the video
const REHEARSAL_MS = 1000;

export interface Flight {
    // The album page has rendered its cover. A follower knows its own from the start.
    arrive: (cover?: HTMLElement) => void;
    cancel: () => void;
    // The cover on the album page, once there is one
    cover: () => HTMLElement | undefined;
    // For one that never took off
    discard: () => void;
    fadeAway: () => void;
    // Whether it was built for the size the window has now
    fits: () => boolean;
    // Turns around if it is on its way to the other end
    head: (home: boolean) => void;
    isHeadingHome: () => boolean;
    // Takes others along, which do as it does from then on
    join: (others: Flight[]) => void;
    // Ends it on the spot with a short fade
    land: () => void;
    // Once it has ended in any way
    landed: Promise<void>;
    layer: HTMLElement;
    // On the way home, but the tile was clicked again: heads for a page that is yet to come
    leaveAgain: () => void;
    // Draws the card once where nobody sees it. The first time costs the graphics card two frames.
    rehearse: (video: HTMLVideoElement) => Promise<void>;
    // How long it takes to the end it is heading for
    remaining: () => number;
    // Ends it on the spot without one
    retire: () => void;
    takenOffAt?: number;
    takeOff: () => Promise<unknown>;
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
    // Where it starts on the way back, otherwise not known yet
    cover?: HTMLElement;
    duration: number;
    // For a follower: its cover on the album page, and the motion that all of them share
    following?: { landing: HTMLElement; motion: Motion };
    onEnd?: (flight: Flight) => void;
    place: Place;
    stack: HTMLElement;
    tile: HTMLElement;
}

interface Pose {
    angle: number;
    scale: number;
    // The center, from the top left of the stack
    x: number;
    y: number;
}

export function createFlight(options: FlightOptions): Flight {
    const { duration, following, onEnd, place, stack, tile } = options;
    let { cover } = options;
    const isBack = !!cover;
    const { clientHeight: stackHeight, clientWidth: stackWidth } = stack;
    const center = { x: place.left + place.width / 2, y: place.top + place.height / 2 };

    const centerOf = (node: HTMLElement) => {
        const box = node.getBoundingClientRect();
        const frame = stack.getBoundingClientRect();
        return { x: box.x + box.width / 2 - frame.x, y: box.y + box.height / 2 - frame.y };
    };

    // Everything is measured before the first change, so that the page is laid out only once
    const css = getComputedStyle(tile);
    const tileWidth = parseFloat(css.width);
    const tileScale = tileWidth / place.width;
    const unscaled = (value: string) =>
        value.replace(/([\d.]+)px/g, (_, px) => `${Number(px) / tileScale}px`);
    const tileRadius = unscaled(css.borderTopLeftRadius);
    const readTile = () => ({
        boxShadow: css.boxShadow,
        pose: {
            ...centerOf(tile),
            angle: readTransform(css.transform).angle,
            // Smaller while it is pressed
            scale: tileScale * (parseFloat(css.scale) || 1),
        } satisfies Pose,
        scale: css.scale,
        transform: css.transform,
        translate: css.translate,
    });
    let tileState = readTile();

    // The cover on the album page has the same pose, because it hangs on the artwork's ID
    const {
        angle,
        x: poseX,
        y: poseY,
    } = readTransform(tile.style.getPropertyValue('--album-pose'));
    const pagePose: Pose = { angle, scale: 1, x: center.x + poseX, y: center.y + poseY };
    const { easing, progress } =
        following?.motion ??
        createMotion(pagePose.x - tileState.pose.x, pagePose.y - tileState.pose.y);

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

    // Already drawn when the pointer goes down, like everything that costs time
    const drawTileShadow = () => {
        if (tileWidth < MIN_SHADOW_SIZE) return;
        tileShadow.style.boxShadow = unscaled(tileState.boxShadow);
    };
    drawTileShadow();
    tileShadow.style.borderRadius = tileRadius;
    pageShadow.style.boxShadow = place.shadow;
    pageShadow.style.borderRadius = place.radius;
    art.style.borderRadius = isBack ? place.radius : tileRadius;

    const still = copyStill(cover ?? tile);
    still.removeAttribute('class');
    still.removeAttribute('style');
    // Nobody sees it behind a video, and drawing it would cost a frame at takeoff
    const showStill = (isShown: boolean) => (still.style.visibility = isShown ? '' : 'hidden');
    showStill(!(cover ?? tile).querySelector('[data-playing]'));
    art.append(still);
    if (!following) stack.append(layer);
    // Small tiles keep the still they have until the card is big enough for the sharp one, and get
    // it back on the way home
    const isSmall = tileScale < SHARP_SCALE;
    const loadSecondStill = async () => {
        if (isBack) return loadSmallStill(tile, cover!);
        // Most followers do not get much bigger
        return following && !isSmall ? undefined : loadSharpStill(tile);
    };
    const secondStill = loadSecondStill();
    if (!isBack && !isSmall) void secondStill.then((image) => image && still.append(own(image)));

    const followers: Flight[] = [];
    let isHome = isBack;
    let isOver = false;
    // Changes with every turn, for whatever was waiting for the old direction
    let leg = 0;
    let animations: Animation[] = [];
    let videoFade: Animation | undefined;
    let loan: CoverLoan | undefined;
    let onArrival: (() => void) | undefined;
    let offset = { x: 0, y: 0 };
    let pageOffset = { x: 0, y: 0 };
    let settled: Promise<unknown> | undefined;

    const target = () => (isHome ? tile : cover);
    const elapsed = () => Number(animations[0]?.currentTime ?? 0);

    const watching = new AbortController();
    const resizing = new ResizeObserver(() => {
        if (!self.fits()) self.land();
    });

    let onLanded = () => {};
    const landed = new Promise<void>((resolve) => (onLanded = resolve));

    const finish = (slot?: HTMLElement | null) => {
        isOver = true;
        watching.abort();
        resizing.disconnect();
        videoFade?.cancel();
        loan?.end(slot ?? undefined);
        show(tile);
        if (cover) show(cover);
        onLanded();
        onEnd?.(self);
    };

    const fadeOut = (ms: number) =>
        layer.animate({ opacity: 0 }, { duration: ms, fill: 'forwards' }).finished;

    const correct = (next: typeof offset) => {
        if (next.x === offset.x && next.y === offset.y) return;
        offset = next;
        settled = correction.animate(
            { translate: `${next.x}px ${next.y}px` },
            {
                duration: Math.max(SETTLE_MS, self.remaining()),
                easing: 'ease-in-out',
                fill: 'forwards',
            },
        ).finished;
    };

    // The end it is heading for may be somewhere slightly different. Returns whether it is off.
    const settle = () => {
        const goal = target();
        if (!goal || isOver) return false;
        const planned = isHome ? tileState.pose : pagePose;
        if (Math.abs(goal.offsetWidth - (isHome ? tileWidth : place.width)) > 1) {
            self.land();
            return false;
        }
        const actual = centerOf(goal);
        const next = { x: actual.x - planned.x, y: actual.y - planned.y };
        const distance = Math.max(Math.abs(next.x - offset.x), Math.abs(next.y - offset.y));
        if (distance * devicePixelRatio <= 0.5) return false;
        if (!isHome) pageOffset = next;
        correct(next);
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
        // A late or caught flight can be there before its page has faded in
        const page = target()?.closest('[data-page]');
        while (page && Number(getComputedStyle(page).opacity) < 1) {
            await nextFrame();
            if (isStale()) return;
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
        const needsImage = (!loan?.video || !getSlot(goal)) && !!still.querySelector('img');
        const decoded = needsImage
            ? goal
                  .querySelector('img')
                  ?.decode()
                  .then(
                      () => true,
                      () => false,
                  )
            : undefined;
        const [isReady] = await Promise.all([
            needsImage ? Promise.race([decoded, sleep(STILL_WAIT_MS)]) : true,
            // Until the last one is there, they can still turn around together
            ...followers.map((follower) => follower.landed),
        ]);
        if (isStale()) return;
        if (!isReady) {
            // It was hidden below a video that has no place here
            showStill(true);
            // And a flight that turned around has faded its sharp still out again
            if (!isBack) {
                still
                    .querySelectorAll('img')
                    .forEach((image) => image.getAnimations().forEach((fade) => fade.cancel()));
            }
            const remove = keepStill(still, goal);
            void decoded?.then((isDecoded) => isDecoded && remove());
        }
        finish(getSlot(goal));
        layer.remove();
    };

    const followLeg = () => {
        const current = ++leg;
        void Promise.all(animations.map((animation) => animation.finished)).then(
            () => {
                if (leg === current && !isOver) void touchDown();
            },
            // The fade of the video is cancelled if the flight ends early
            () => undefined,
        );
    };

    const self: Flight = {
        arrive: (next = following?.landing) => {
            if (isOver || cover || !next) return;
            cover = next;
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
            followers.forEach((follower) => follower.cancel());
            void fadeOut(SETTLE_MS).then(() => {
                finish(getSlot(tile));
                layer.remove();
            });
        },
        cover: () => cover,
        discard: () => layer.remove(),
        fadeAway: () => {
            followers.forEach((follower) => follower.fadeAway());
            void fadeOut(FADE_MS).then(self.retire);
        },
        fits: () => stack.clientWidth === stackWidth && stack.clientHeight === stackHeight,
        head: (home) => {
            if (isOver || home === isHome) return;
            followers.forEach((follower) => follower.head(home));
            isHome = home;
            const rate = isHome === isBack ? 1 : -1;
            // Already there. Playing on would begin again at the far end.
            if (rate > 0 ? elapsed() >= duration : elapsed() <= 0) {
                self.land();
                return;
            }
            if (isHome) holdStill(tile, tileState);
            animations.forEach((animation) => {
                animation.updatePlaybackRate(rate);
                animation.play();
            });
            // Known without measuring in the middle of the animation. Landing checks it again.
            correct(isHome ? { x: 0, y: 0 } : pageOffset);
            followLeg();
        },
        isHeadingHome: () => isHome,
        join: (others) => {
            followers.push(...others);
            // Behind this one, and only now that all of them are measured
            layer.before(...others.map((other) => other.layer));
            others.forEach((other) => {
                void other.takeOff();
                other.arrive();
            });
        },
        land: () => {
            if (isOver) return;
            const goal = target();
            if (!goal) {
                self.cancel();
                return;
            }
            followers.forEach((follower) => follower.land());
            // The page shows its cover right away, and the card fades out over it
            if (loan?.video) art.append(copyFrame(loan.video));
            finish(getSlot(goal));
            void fadeOut(SETTLE_MS).then(() => layer.remove());
        },
        landed,
        layer,
        leaveAgain: () => {
            // Only the clicked cover has a place on the page to come
            followers.forEach((follower) => follower.cancel());
            // Stays hidden: its page is fading out and does not come back
            cover = undefined;
            self.head(false);
        },
        rehearse: async (playing) => {
            const video = playing.cloneNode() as HTMLVideoElement;
            video.preload = 'auto';
            art.append(video);
            card.style.scale = String(tileScale);
            card.style.rotate = '2deg';
            await Promise.race([
                new Promise((resolve) => video.requestVideoFrameCallback(resolve)),
                sleep(REHEARSAL_MS),
            ]);
            // Too faint to change any pixel, but not left out like something at zero
            layer.style.opacity = '0.002';
            for (let i = 0; i < 5; i++) await nextFrame();
            layer.remove();
            video.removeAttribute('src');
            video.load();
        },
        remaining: () => (isHome === isBack ? duration - elapsed() : elapsed()),
        retire: () => {
            followers.forEach((follower) => follower.retire());
            if (!isOver) finish(getSlot(target() ?? tile));
            layer.remove();
        },
        takeOff: () => {
            // A prepared one was created a while ago
            if (!isBack && !following) {
                tileState = readTile();
                drawTileShadow();
            }
            const [start, end] = isBack ? [pagePose, tileState.pose] : [tileState.pose, pagePose];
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
            if (isSmall) {
                void Promise.all([secondStill, animations[0].ready]).then(([loaded]) => {
                    if (!loaded || isOver) return;
                    const image = own(loaded);
                    still.append(image);
                    const fade = (node: Element, [from, to]: number[], opacity: number[]) => {
                        const begin = Math.max(from, elapsed() / duration);
                        const offset = [0, begin, Math.min(1, begin + to - from), 1];
                        // Has the time of all the others, so that it turns around with them
                        const animation = animate(node, { offset, opacity });
                        animation.playbackRate = animations[0].playbackRate;
                        animation.currentTime = elapsed();
                        animations.push(animation);
                        return animation;
                    };
                    if (loan?.video && !getSlot(tile)) {
                        // Already there in full below the video
                        image.style.visibility = 'visible';
                        videoFade = fade(loan.video, VIDEO_FADE, [1, 1, 0, 0]);
                        return;
                    }
                    const half = whenHalf(start.scale, end.scale, progress.scale);
                    fade(image, [half, half + SHARP_FADE_MS / duration], [0, 0, 1, 1]);
                });
            }
            loan = borrowCover(getSlot(cover ?? tile), art, !!following);
            showStill(!loan.video);
            if (cover) {
                holdStill(tile, tileState);
                hide(cover);
            }
            hide(tile);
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

// What the video shows right now, for when it is needed elsewhere
function copyFrame(video: HTMLVideoElement) {
    const copy = document.createElement('canvas');
    copy.width = video.videoWidth;
    copy.height = video.videoHeight;
    copy.style.opacity = getComputedStyle(video).opacity;
    copy.getContext('2d')?.drawImage(video, 0, 0);
    return copy;
}

// Without the video, which would load a second time
function copyStill<T extends Element>(node: T) {
    const copy = node.cloneNode() as T;
    copy.removeAttribute('data-waiting-for');
    for (const child of node.children) {
        if (!child.matches('[data-cover-slot]')) copy.append(copyStill(child));
    }
    return copy;
}

const getSlot = (cover: HTMLElement) => cover.querySelector<HTMLElement>('[data-cover-slot]');

const hide = (cover: HTMLElement) => (cover.style.visibility = 'hidden');

// Keeps the pointer from lifting the tile before the cover is back on it. It moves on from there
// once it is shown.
const holdStill = (
    tile: HTMLElement,
    {
        boxShadow,
        scale,
        transform,
        translate,
    }: Record<'boxShadow' | 'scale' | 'transform' | 'translate', string>,
) => Object.assign(tile.style, { boxShadow, scale, transform, transition: 'none', translate });

const show = (cover: HTMLElement) =>
    Object.assign(cover.style, {
        boxShadow: '',
        scale: '',
        transform: '',
        transition: '',
        translate: '',
        visibility: '',
    });

// Covers the page's own image until that can be shown, for good if it never can. The image may not
// even be there yet, if it waits for its turn to load.
function keepStill(still: HTMLElement, cover: HTMLElement) {
    const holder = element(styles.art, cover);
    holder.append(still);
    const remove = () => {
        holder.remove();
        cover.removeEventListener('load', onLoad, true);
    };
    const onLoad = ({ target }: Event) => {
        if (!(target instanceof HTMLImageElement) || holder.contains(target)) return;
        void target.decode().then(remove, () => undefined);
    };
    cover.addEventListener('load', onLoad, true);
    return remove;
}

let lastSharp: undefined | { image: Promise<HTMLImageElement | undefined>; url: string };

// Gets the sharp still in line behind the covers on screen. Returns a function that calls it off,
// so that a pointer moving across a page of covers does not ask for one after the other.
export function expectSharpStill(artwork: HTMLElement) {
    const url = getSharpUrl(artwork);
    if (!url) return undefined;
    return imageQueue.request(url, {
        isActive: () =>
            artwork.isConnected &&
            !artwork.closest('[inert]') &&
            // Its video may have started to play in the meantime
            getSharpUrl(artwork) === url,
        isAhead: true,
        onStart: () => void loadSharpStill(artwork),
    });
}

export async function loadSharpStill(artwork: HTMLElement) {
    const url = getSharpUrl(artwork);
    if (!url) return undefined;
    // Asked for when the pointer comes near, and again when it goes down
    if (lastSharp?.url !== url) lastSharp = { image: loadImage(url), url };
    return lastSharp.image;
}

// The still the page is going to load, for a cover that is not hidden by its video anyway
function getSharpUrl(artwork: HTMLElement) {
    // A cover that waits for its turn has no image yet
    const waiting = artwork.querySelector<HTMLElement>('[data-waiting-for]') ?? artwork;
    const image = artwork.querySelector('img');
    const small = image?.src ?? waiting.dataset.waitingFor;
    if (!small || artwork.querySelector('[data-playing]')) return undefined;
    // Without a size the server sends the original
    const original = small.replace(/&size=\d+/, '');
    if (image && small === original) return undefined;
    const width = artwork.matches('[data-portrait]') ? PORTRAIT_WIDTH : DETAIL_COVER_WIDTH;
    const size = getCoverTier(getDetailCoverSize(width));
    const isSized = !!size && small.includes('/rest/getCoverArt');
    const url = isSized ? `${original}&size=${size}` : original;
    return url === small && image ? undefined : url;
}

const loadImage = (url: string) => {
    const image = new Image();
    image.src = url;
    return image.decode().then(
        () => image,
        () => undefined,
    );
};

// The still of the tile itself, unless the video hides it there too
async function loadSmallStill(tile: HTMLElement, cover: HTMLElement) {
    const image = tile.querySelector('img');
    const isHidden = getSlot(tile) && cover.querySelector('[data-playing]');
    return image && !isHidden ? loadImage(image.src) : undefined;
}

export const nextFrame = () => new Promise<unknown>((resolve) => requestAnimationFrame(resolve));

// The same image can be on screen already, in another flight or on a tile, and stays there
function own(image: HTMLImageElement) {
    if (!image.isConnected) {
        // As an earlier flight may have left it
        image.getAnimations().forEach((fade) => fade.cancel());
        image.style.visibility = '';
        return image;
    }
    const copy = new Image();
    copy.src = image.src;
    return copy;
}

function readTransform(transform: string) {
    const { a, b, e, f } = new DOMMatrix(transform);
    return { angle: (Math.atan2(b, a) * 180) / Math.PI, x: e, y: f };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// The part of a flight after which the card passes the size where the stills change places
function whenHalf(start: number, end: number, progress: (ms: number) => number) {
    const isPast = (part: number) => {
        const scale = start + (end - start) * progress(part * FLIGHT_MS);
        return start < end ? scale >= SHARP_SCALE : scale <= SHARP_SCALE;
    };
    let part = 0;
    while (part < 1 && !isPast(part)) part += 0.01;
    return part;
}
