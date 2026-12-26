import { borrowCover, type CoverLoan } from '/@/renderer/components/item-image/cover-playback';

// Moves whole pages like panes: the old one is picked up and pushed out of the way, while the new
// one comes in behind it and is put down. A page can be sent elsewhere at any time, and goes on
// from where it is.

// Together close to the time of a flight in cover-flight.ts, or one of them looks out of place
const LIFT_MS = 100;
const SLIDE_MS = 250;
const DROP_MS = 100;
// The same as in page-stack.module.css
const FADE_MS = 200;
// In percent of the height, which leaves a gap between the two
const DISTANCE = 105;
export const MOVE_MS = LIFT_MS + SLIDE_MS + DROP_MS;

const LIFTED = { opacity: '0.5', scale: '0.96' };
const AT_REST = { opacity: '1', scale: '1', translate: '0 0' };

const moves = new Map<HTMLElement, Animation>();
// Animated covers stand still while anything moves
let hold: CoverLoan | undefined;

export const canMovePages = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Pose extends Keyframe {
    opacity: string;
    scale: string;
    translate: string;
}

// Picks up the page on screen ahead of the next one, until movePages or putDownPage is called.
// Resolves once that can be seen. From then on, it goes on even while the main thread is busy.
export function liftPage(page: HTMLElement) {
    const start = read(page);
    const { ready } = play(page, [start, { ...start, ...LIFTED }], liftTime(start), 'ease-out');
    return whenStarted(ready);
}

export const whenStarted = (ready: Promise<unknown>) =>
    Promise.race([
        // Rejects if something else takes the page over before that
        ready.catch(() => undefined),
        // A hidden window has no frames
        new Promise((resolve) => window.setTimeout(resolve, 50)),
    ]);

// Once another page is the one on screen. The new one comes from below if `direction` is 1, and
// from above if it is -1. If it is 0 they fade, which only takes something here if they moved.
export function movePages(from: HTMLElement | undefined, to: HTMLElement, direction: number) {
    // Some may be gone by now, after several clicks in a row
    [...moves.keys()].filter((page) => !page.isConnected).forEach(release);
    const others = new Set(moves.keys());
    if (from && direction) others.add(from);
    others.delete(to);

    if (!direction) {
        others.forEach((page) => {
            const start = read(page);
            leave(page, [start, { ...start, opacity: '0' }], FADE_MS);
        });
        if (moves.has(to)) leave(to, [read(to), AT_REST], DROP_MS);
        return;
    }

    const lift = Math.max(0, ...[...others].map((page) => liftTime(read(page))));
    const duration = lift + SLIDE_MS + DROP_MS;
    const lifted = lift / duration;
    const arrived = (lift + SLIDE_MS) / duration;
    const travel = (page: HTMLElement, start: Pose, end: string, last: Pose) =>
        leave(
            page,
            [
                { ...start, easing: 'ease-out' },
                {
                    ...LIFTED,
                    easing: 'cubic-bezier(0.4, 0.1, 0.5, 1)',
                    offset: lifted,
                    translate: start.translate,
                },
                { ...LIFTED, easing: 'ease-out', offset: arrived, translate: end },
                last,
            ],
            duration,
        );
    others.forEach((page) => {
        const end = `0 ${-direction * DISTANCE}%`;
        travel(page, read(page), end, { ...LIFTED, translate: end });
    });
    const outside = { ...LIFTED, translate: `0 ${direction * DISTANCE}%` };
    travel(to, moves.has(to) ? read(to) : outside, '0 0', AT_REST);
}

// The page that was picked up stays after all
export function putDownPage(page: HTMLElement) {
    const isHeld = moves.has(page) && !moves.get(page)!.onfinish;
    if (isHeld) leave(page, [read(page), AT_REST], DROP_MS);
}

// The page is back in the hands of the style sheet afterwards
function leave(page: HTMLElement, frames: Keyframe[], duration: number) {
    const animation = play(page, frames, duration);
    animation.onfinish = () => release(page);
}

function play(page: HTMLElement, frames: Keyframe[], duration: number, easing = 'linear') {
    hold ??= borrowCover(null, page);
    page.dataset.moving = '';
    const animation = page.animate(frames, { duration, easing, fill: 'both' });
    moves.get(page)?.cancel();
    moves.set(page, animation);
    return animation;
}

function read(page: HTMLElement): Pose {
    const { opacity, scale, translate } = getComputedStyle(page);
    return {
        opacity,
        scale: scale === 'none' ? '1' : scale,
        translate: translate === 'none' ? '0 0' : translate,
    };
}

export const stopMoves = () => [...moves.keys()].forEach(release);

// How long it takes until the page is up, which it may be in part
const liftTime = ({ opacity }: Pose) => LIFT_MS * Math.max(0, (Number(opacity) - 0.5) / 0.5);

function release(page: HTMLElement) {
    moves.get(page)?.cancel();
    moves.delete(page);
    delete page.dataset.moving;
    if (moves.size) return;
    hold?.end();
    hold = undefined;
}
