import type { RefObject } from 'react';

import isEqual from 'lodash/isEqual';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { createMotion } from '/@/renderer/features/shared/cover-flight/flight-motion';
import { ROW, SLEEVE } from '/@/renderer/features/songs/components/trail/trail-layout';
import { Trail } from '/@/renderer/features/songs/store/trail.store';
import { Song } from '/@/shared/types/domain-types';

// As in cover-flight.ts
const FORTH_MS = 520;
const BACK_MS = 450;
const FADE_MS = 380;
// The part of the way back in which the video gives way to the still of the sleeve
const VIDEO_FADE = [0.5, 0.9];
// This close to the current song, the line follows the music
const FOLLOW_DISTANCE = 40;
// Rows that are kept outside of the view
const SPARE_ROWS = 2;

export interface TrailLayout {
    // Of the part that scrolls
    height: number;
    left: number;
    // Where the row of the current song is in there
    rest: number;
    // For the artwork of the current song. None in a narrow window.
    spot?: { left: number; size: number; top: number };
    top: number;
    width: number;
}

export const recordOf = ({ albumId, imageId }: Song) => `${albumId} ${imageId}`;

export const useTrailLayout = (
    page: RefObject<HTMLElement | null>,
    spot: RefObject<HTMLElement | null>,
    roll: RefObject<HTMLElement | null>,
) => {
    const [layout, setLayout] = useState<TrailLayout>();
    useLayoutEffect(() => {
        const measure = () => {
            // The page is still smaller while it opens
            const { left, top, width } = page.current!.getBoundingClientRect();
            const scale = width / parseFloat(getComputedStyle(page.current!).width) || 1;
            const [inner, place] = [roll, spot].map((ref) => {
                const box = ref.current!.getBoundingClientRect();
                return {
                    height: box.height / scale,
                    left: (box.left - left) / scale,
                    top: (box.top - top) / scale,
                    width: box.width / scale,
                };
            });
            const next: TrailLayout = {
                height: inner.height,
                left: inner.left,
                rest: place.height
                    ? place.top + place.height / 2 - inner.top
                    : Math.min(200, inner.height / 3),
                spot: place.height
                    ? {
                          left: place.left,
                          size: place.width,
                          top: place.top,
                      }
                    : undefined,
                top: inner.top,
                // Without the scrollbar next to it
                width: roll.current!.parentElement!.clientWidth,
            };
            setLayout((before) => (isEqual(before, next) ? before : next));
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(page.current!);
        return () => observer.disconnect();
    }, [page, roll, spot]);
    return layout;
};

interface Offset {
    scale: number;
    x: number;
    y: number;
}

const HERE = { scale: 1, x: 0, y: 0 };

// Between a sleeve on the line and the spot, where the cover is without any transform
const fly = (cover: HTMLElement, from: Offset, to: Offset, duration: number) => {
    const layers = [cover, cover.firstElementChild!, cover.firstElementChild!.firstElementChild!];
    const { easing } = createMotion(to.x - from.x, to.y - from.y);
    const frames = [
        { easing: easing.x, transform: [`translateX(${from.x}px)`, `translateX(${to.x}px)`] },
        { easing: easing.y, transform: [`translateY(${from.y}px)`, `translateY(${to.y}px)`] },
        { easing: easing.scale, transform: [`scale(${from.scale})`, `scale(${to.scale})`] },
    ];
    return layers.map((layer, i) =>
        layer.animate(
            { transform: frames[i].transform },
            { duration, easing: frames[i].easing, fill: 'both' },
        ),
    );
};

const fade = (cover: HTMLElement, opacity: number[]) =>
    cover.animate({ opacity }, { duration: FADE_MS, easing: 'ease-out', fill: 'both' });

const fadeVideo = (cover: HTMLElement) =>
    [...cover.querySelectorAll('[data-cover-slot]')].map((slot) =>
        slot.animate(
            { offset: [0, ...VIDEO_FADE, 1], opacity: [1, 1, 0, 0] },
            { duration: BACK_MS, fill: 'both' },
        ),
    );

interface MotionOptions {
    canMove: () => boolean;
    // By the IDs of their steps
    covers: RefObject<Map<string, HTMLElement>>;
    last: number;
    layout?: TrailLayout;
    places?: number[];
    roll: RefObject<HTMLElement | null>;
    trail: Trail;
}

// The songs whose covers are on the spot or on their way, and the last one that is back on the line
interface Shown {
    before?: string;
    landed?: string;
    now: string;
}

const landCover = (shown: Shown): Shown =>
    shown.before ? { landed: shown.before, now: shown.now } : shown;

// Keeps the current song in its place while the line below moves on, and carries its cover from the
// line to the spot, and that of the song before back. Once the user scrolls away, the line stays.
export const useTrailMotion = (options: MotionOptions) => {
    const { layout, trail } = options;
    const { at } = trail;
    const { id } = trail.steps[at];
    const latest = useRef(options);
    useLayoutEffect(() => {
        latest.current = options;
    });

    // The cover of the song before stays until it is back in its place on the line
    const [shown, setShown] = useState<Shown>({ now: id });
    if (shown.now !== id) setShown({ before: shown.now, now: id });
    const [away, setAway] = useState<'above' | 'below'>();
    const [rows, setRows] = useState({ first: 0, last: -1 });

    const seen = useRef({ at, id });
    const isFollowing = useRef(true);
    const glideCount = useRef(0);
    // Where a glide has scrolled to, to tell it from the user
    const ownScroll = useRef(-Infinity);
    // The browser moves a line that gets shorter before anything else can
    const position = useRef(0);
    const flights = useRef<Animation[]>([]);

    const actions = useMemo(() => {
        const update = () => {
            const { layout, roll } = latest.current;
            if (!roll.current || !layout) return;
            const { scrollTop } = roll.current;
            position.current = scrollTop;
            const first = Math.floor((scrollTop - layout.rest) / ROW) - SPARE_ROWS;
            const next = {
                first: Math.max(0, first),
                last: Math.ceil((scrollTop + layout.height - layout.rest) / ROW) + SPARE_ROWS,
            };
            setRows((before) => (isEqual(before, next) ? before : next));
            const distance = scrollTop - seen.current.at * ROW;
            const side = distance < 0 ? 'above' : 'below';
            setAway(isFollowing.current ? undefined : side);
        };
        const scrollTo = (top: number) => {
            const element = latest.current.roll.current!;
            element.scrollTop = top;
            ownScroll.current = element.scrollTop;
            update();
        };
        const glide = (target: number) => {
            const run = ++glideCount.current;
            const { canMove, layout, roll } = latest.current;
            if (!canMove()) {
                scrollTo(target);
                return;
            }
            // Not past hundreds of songs
            const far = (layout?.height ?? 0) * 1.5;
            const from = Math.min(target + far, Math.max(target - far, roll.current!.scrollTop));
            const start = performance.now();
            const step = (now: number) => {
                if (run !== glideCount.current || !roll.current) return;
                const part = Math.min(1, Math.max(0, (now - start) / BACK_MS));
                scrollTo(from + (target - from) * (1 - (1 - part) ** 3));
                if (part < 1) requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        };
        const cancelFlights = () => {
            flights.current.forEach((animation) => animation.cancel());
            flights.current = [];
        };
        const land = () => {
            glideCount.current++;
            setShown(landCover);
        };
        return {
            back: () => {
                isFollowing.current = true;
                glide(seen.current.at * ROW);
                update();
                latest.current.roll.current?.focus({ preventScroll: true });
            },
            cancelFlights,
            follow: () => {
                isFollowing.current = true;
            },
            glide,
            // A hand on the line stops whatever moves
            land,
            onScroll: () => {
                const { scrollTop } = latest.current.roll.current!;
                if (Math.abs(scrollTop - ownScroll.current) > 1.5) {
                    // It can come back to the same place
                    ownScroll.current = -Infinity;
                    glideCount.current++;
                    isFollowing.current =
                        Math.abs(scrollTop - seen.current.at * ROW) < FOLLOW_DISTANCE;
                }
                update();
            },
            scrollTo,
            update,
        };
    }, []);

    // Everything else that it needs is only a means to get there
    useLayoutEffect(() => {
        const { canMove, covers, last, places, roll, trail } = latest.current;
        if (!layout || !places || !roll.current) return;
        const { at: oldAt, id: oldId } = seen.current;
        seen.current = { at, id };
        const { scrollTop } = roll.current;
        if (oldId === id) {
            // The first songs of a long trail were forgotten, or the window has another size
            actions.land();
            const kept = position.current + (at - oldAt) * ROW;
            actions.scrollTo(isFollowing.current ? at * ROW : kept);
            return;
        }

        actions.cancelFlights();
        const target = isFollowing.current ? at * ROW : scrollTop;
        if (isFollowing.current) actions.glide(target);
        actions.update();

        const { left, spot, top } = layout;
        const oldIndex = trail.steps.findIndex((step) => step.id === oldId);
        const old = trail.steps[oldIndex];
        const [cover, oldCover] = [covers.current.get(id), covers.current.get(oldId)];
        const isSame = old && recordOf(old.song) === recordOf(trail.steps[at].song);
        const end = () => setShown((latest) => (latest.now === id ? landCover(latest) : latest));
        if (!canMove() || !spot || !cover || isSame) {
            end();
            return;
        }

        // From the spot to the sleeve, once the line has scrolled that far. None if that is out of view.
        const offsetOf = (flown: HTMLElement, index: number, scroll: number) => {
            const y = layout.rest + index * ROW - scroll;
            if (y < SLEEVE / 2 || y > layout.height - SLEEVE / 2) return undefined;
            const scale = SLEEVE / spot.size;
            // The sleeve is as many pixels off its place, but the cover has shrunk
            const artwork = flown.querySelector<HTMLElement>('[style*="--album-pose"]');
            const pose = new DOMMatrix(artwork?.style.getPropertyValue('--album-pose'));
            return {
                scale,
                x: left + places[index] - (spot.left + spot.size / 2) + pose.e * (1 - scale),
                y: top + y - (spot.top + spot.size / 2) + pose.f * (1 - scale),
            } satisfies Offset;
        };
        const from = offsetOf(cover, at, scrollTop);
        const animations = from ? fly(cover, from, HERE, FORTH_MS) : [fade(cover, [0, 1])];
        if (oldCover) {
            // Another song of the record can have its sleeve
            const next = trail.steps[oldIndex + 1];
            const isTaken = oldIndex < last && next && recordOf(next.song) === recordOf(old!.song);
            const home = old && !isTaken ? offsetOf(oldCover, oldIndex, target) : undefined;
            animations.push(
                ...(home
                    ? [...fly(oldCover, HERE, home, BACK_MS), ...fadeVideo(oldCover)]
                    : [fade(oldCover, [1, 0])]),
            );
        }
        flights.current = animations;
        void Promise.all(animations.map(({ finished }) => finished)).then(end, () => undefined);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [at, id, layout]);

    // Only now that the cover of the song before is gone, or it would be back on the spot for a frame
    useLayoutEffect(() => {
        if (!shown.before) actions.cancelFlights();
    }, [actions, shown.before]);

    useLayoutEffect(
        () => () => {
            glideCount.current++;
            actions.cancelFlights();
        },
        [actions],
    );

    const { back, follow, land, onScroll } = actions;
    return {
        away,
        back,
        flying: shown.before,
        follow,
        land,
        landed: shown.landed,
        onScroll,
        rows,
    };
};
