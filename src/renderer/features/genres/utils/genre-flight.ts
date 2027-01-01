import styles from './genre-flight.module.css';

import { borrowCover } from '/@/renderer/components/item-image/cover-playback';

// Turns the tile of a genre into the first band on its page, and back: its color, its icon and the
// records that can be seen on both pages move to their new places, everything else fades. On the way
// to a genre below, the bands stay where they are and the new one comes out from behind them.
// All of it is drawn above the two pages, while PageStack fades them into each other.

const FLIGHT_MS = 520;
const EASING = 'cubic-bezier(.3, .75, .2, 1)';
// What is only on one of the pages is gone early, or comes late
const FADE_OUT = { duration: FLIGHT_MS * 0.35, easing: 'ease-out' };
const FADE_IN = { delay: FLIGHT_MS * 0.4, duration: FLIGHT_MS * 0.6, easing: 'ease-in-out' };
// Each record takes off a little later than the one before
const STAGGER_MS = 20;
const MAX_STAGGERED = 8;
// Until the movement starts, see whenSteady
const STEADY_FRAMES = 3;
const MAX_HOLD_MS = 90;

interface Box {
    height: number;
    width: number;
    x: number;
    y: number;
}

let end: (() => void) | undefined;

// Once `to` has taken the place of `from` on screen, with both still in the document. Returns whether
// anything flies.
export function flyBetweenGenres(
    stack: HTMLElement,
    from: HTMLElement | undefined,
    to: HTMLElement,
    isRehearsal = false,
) {
    end?.();
    if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const [oldBands, newBands] = [findBands(from), findBands(to)];
    if (!oldBands.length && !newBands.length) return false;

    const frame = stack.getBoundingClientRect();
    const boxOf = (node: Element): Box => {
        const { height, width, x, y } = node.getBoundingClientRect();
        return { height, width, x: x - frame.x, y: y - frame.y };
    };
    const isInView = ({ height, width, x, y }: Box) =>
        width > 0 && y + height > 0 && y < frame.height && x + width > 0 && x < frame.width;
    const layer = document.createElement('div');
    layer.className = styles.layer;
    // Where something in the layer stands in for it
    const hidden: HTMLElement[] = [];
    const animations: Animation[] = [];
    const animate = (node: Element, frames: Keyframe[], options: KeyframeAnimationOptions = {}) =>
        animations.push(
            node.animate(frames, {
                duration: FLIGHT_MS,
                easing: EASING,
                fill: 'both',
                ...options,
            }),
        );
    const place = (node: HTMLElement, { height, width, x, y }: Box, parent = layer) => {
        Object.assign(node.style, {
            height: `${height}px`,
            left: `${x}px`,
            position: 'absolute',
            top: `${y}px`,
            width: `${width}px`,
        });
        parent.append(node);
        return node;
    };
    const moveTo = (box: Box, { height, width, x, y }: Box) => ({
        transform: `translate(${x - box.x}px, ${y - box.y}px) scale(${width / box.width}, ${height / box.height})`,
    });

    // Every change to the pages waits until everything is measured
    const starts: (() => void)[] = [];

    // What lets it go, if both can be seen
    const readyIcon = (old: HTMLElement | null, next: HTMLElement | null) => {
        if (!old || !next) return undefined;
        const [start, stop] = [boxOf(old), boxOf(next)];
        if (!isInView(start) || !isInView(stop)) return undefined;
        const colors = [old, next].map((icon) => getComputedStyle(icon).color);
        return () => {
            hidden.push(old, next);
            const icon = place(copy(next), stop);
            animate(icon, [
                { ...moveTo(stop, start), color: colors[0], transformOrigin: '0 0' },
                { color: colors[1], transform: 'none', transformOrigin: '0 0' },
            ]);
        };
    };

    const tile = (oldBands.length ? to : from).querySelector<HTMLElement>(
        `[data-genre-tile="${CSS.escape((oldBands[0] ?? newBands[0]).dataset.genreBand!)}"]`,
    );
    if (!oldBands.length || !newBands.length) {
        const band = oldBands[0] ?? newBands[0];
        const isOpening = !oldBands.length;
        const tileBox = tile && boxOf(tile);
        if (!tile || !tileBox || !isInView(tileBox)) return false;
        const bandBox = boxOf(band);
        const inset = ({ height, width, x, y }: Box, radius: string) => ({
            clipPath: `inset(${y}px ${frame.width - x - width}px ${frame.height - y - height}px ${x}px round ${radius})`,
        });
        const clips = [
            inset(tileBox, getComputedStyle(tile).borderTopLeftRadius),
            inset(bandBox, '0px'),
        ];
        const inOrder = <T>(tileFirst: T[]) => (isOpening ? tileFirst : tileFirst.toReversed());
        const fade = (node: Element, isOnTile: boolean) =>
            isOnTile === isOpening
                ? animate(node, [{ opacity: 1 }, { opacity: 0 }], FADE_OUT)
                : animate(node, [{ opacity: 0 }, { opacity: 1 }], FADE_IN);

        const covers = new Map(
            [...(isOpening ? to : from).querySelectorAll<HTMLElement>('[data-genre-sleeve]')]
                .map((cover) => [cover.dataset.genreSleeve!, { box: boxOf(cover), cover }] as const)
                .filter(([, { box, cover }]) => isInView(box) && cover.querySelector('img')),
        );
        const shared = [...tile.querySelectorAll<HTMLElement>('[data-genre-sleeve]')].flatMap(
            (sleeve) => {
                const record = covers.get(sleeve.dataset.genreSleeve!);
                if (!record) return [];
                // Turned a little, like everywhere else
                return { box: boxOf(sleeve), pose: poseOf(record.cover), record, sleeve };
            },
        );
        // Under the pointer, its covers had their colors until now. The page it is on can't be hovered anymore,
        // but the way back to the tone has only begun.
        const image = tile.querySelector('[data-genre-sleeve] img');
        const isLit = !!image && Number(getComputedStyle(image).opacity) > 0.86;
        const tone = getComputedStyle(tile).backgroundColor;
        const flyIcon = readyIcon(iconOf(isOpening ? tile : band), iconOf(isOpening ? band : tile));

        starts.push(() => {
            hidden.push(tile, band);
            // Its color is behind the records, and what is written on it and the shade are in front
            const [plate, front] = [element(styles.plate), element(styles.plate)];
            plate.style.background = tone;
            layer.append(plate);
            for (const part of [plate, front]) animate(part, inOrder(clips));

            let flying = 0;
            for (const { box, pose, record, sleeve } of shared) {
                // What the edges of the tile cut off
                const cut = [
                    tileBox.y - box.y,
                    box.x + box.width - tileBox.x - tileBox.width,
                    box.y + box.height - tileBox.y - tileBox.height,
                    tileBox.x - box.x,
                ].map((length) => (Math.max(0, length) / box.width) * 100);
                if (Math.max(...cut) >= 100) continue;
                const cutOff = `inset(${cut.map((part) => `${part || -30}%`).join(' ')})`;
                hidden.push(record.cover);
                const ghost = place(element(styles.sleeve), record.box);
                ghost.classList.add(...record.cover.classList);
                ghost.style.transformOrigin = '0 0';
                const art = copy(record.cover.firstElementChild as HTMLElement);
                ghost.append(art);
                const sides = [art];
                if (!isLit) {
                    // The tile has it in the tone of the genre
                    const toned = copy(sleeve);
                    toned.removeAttribute('style');
                    toned.style.setProperty('--tone', tone);
                    toned.style.boxShadow = 'none';
                    ghost.append(toned);
                    sides.push(toned);
                }
                const options = {
                    delay: Math.min(MAX_STAGGERED, flying++) * STAGGER_MS,
                };
                animate(
                    ghost,
                    inOrder([
                        { ...moveTo(record.box, box), clipPath: cutOff },
                        { clipPath: 'inset(-30%)', transform: 'none' },
                    ]),
                    options,
                );
                for (const side of sides) {
                    animate(side, inOrder([{ transform: 'none' }, { transform: pose }]), options);
                }
                if (sides[1]) animate(sides[1], inOrder([{ opacity: 1 }, { opacity: 0 }]), options);
            }

            layer.append(front);
            const faces = [
                [tile, tileBox, bandBox],
                [band, bandBox, tileBox],
            ] as const;
            for (const [node, box, other] of faces) {
                const face = place(copy(node), box, front);
                face.classList.add(styles.face);
                face.toggleAttribute('data-lit', isLit);
                for (const { sleeve } of shared) {
                    face.querySelector(
                        `[data-genre-sleeve="${CSS.escape(sleeve.dataset.genreSleeve!)}"]`,
                    )?.remove();
                }
                if (flyIcon) iconOf(face)!.style.visibility = 'hidden';
                fade(face, node === tile);
                // Along with the corner of the plate
                const away = `translate(${other.x - box.x}px, ${other.y - box.y}px)`;
                const frames = [{ transform: 'none' }, { transform: away }];
                animate(face, (node === tile) === isOpening ? frames : frames.toReversed());
            }
        });
        if (flyIcon) starts.push(flyIcon);
    } else {
        let same = 0;
        while (
            oldBands[same] &&
            oldBands[same].dataset.genreBand === newBands[same]?.dataset.genreBand
        ) {
            same++;
        }
        // Another main genre, which only fades
        if (!same) return false;
        const isDeeper = newBands.length > same;
        // Those that are left behind go back behind the others, unless new ones take their place
        const moving = (isDeeper ? newBands : oldBands)
            .slice(same)
            .map((band) => ({ band, box: boxOf(band) }));
        const staying = newBands.slice(0, same).map((band) => ({ band, box: boxOf(band) }));
        const edge = staying.at(-1)!.box;
        // From the list of genres to the band, and back
        const last = moving.at(-1)?.band;
        const row = [
            ...(isDeeper ? from : to).querySelectorAll<HTMLElement>('[data-genre-icon]'),
        ].find(
            (icon) =>
                icon.dataset.genreIcon === last?.dataset.genreBand &&
                !icon.closest('[data-genre-band]'),
        );
        const icons = [row, last && iconOf(last)].map((icon) => icon ?? null);
        const flyIcon = readyIcon(icons[isDeeper ? 0 : 1], icons[isDeeper ? 1 : 0]);
        starts.push(() => {
            for (const { band, box } of moving.toReversed()) {
                hidden.push(band);
                const away = {
                    transform: `translateX(${edge.x + edge.width - box.x - box.width}px)`,
                };
                const frames = [away, { transform: 'none' }];
                const ghost = place(copy(band), box);
                ghost.style.zIndex = '';
                animate(ghost, isDeeper ? frames : frames.toReversed());
                if (band === last && flyIcon) {
                    iconOf(ghost)!.style.visibility = 'hidden';
                }
            }
            for (const { band, box } of staying.toReversed()) {
                place(copy(band), box).style.zIndex = '';
            }
        });
        if (flyIcon) starts.push(flyIcon);
    }

    for (const start of starts) start();
    stack.append(layer);
    layer.inert = true;
    // Animated covers stand still meanwhile
    const loan = isRehearsal ? undefined : borrowCover(null, layer);
    const watching = new AbortController();
    const resizing = new ResizeObserver(() => landIfMoved());
    const finish = () => {
        if (end !== finish) return;
        end = undefined;
        watching.abort();
        resizing.disconnect();
        layer.remove();
        for (const node of hidden) node.style.opacity = '';
        loan?.end();
    };
    end = finish;
    // Scrolled away under what flies there. Going back to where the page was scrolled to is no reason.
    const goals = hidden
        .filter((node) => to.contains(node))
        .map((node) => ({ box: boxOf(node), node }));
    const landIfMoved = () => {
        const isMoved = goals.some(({ box, node }) => {
            const { x, y } = boxOf(node);
            return Math.abs(x - box.x) + Math.abs(y - box.y) > 1;
        });
        if (isMoved) finish();
    };
    if (isRehearsal) layer.classList.add(styles.rehearsal);
    else {
        // They can be clicked already
        for (const node of hidden) node.style.opacity = '0';
        stack.addEventListener('scroll', landIfMoved, { capture: true, signal: watching.signal });
        resizing.observe(stack);
    }
    // Nothing moves until the first picture is drawn. That can take several frames, and the flight is the
    // fastest in those.
    for (const animation of animations) animation.pause();
    void whenSteady().then(() => {
        if (end === finish) for (const animation of animations) animation.play();
    });
    void Promise.allSettled(animations.map(({ finished }) => finished)).then(finish);
    return true;
}

// Once the graphics card keeps up, which holds back the frames until then
const whenSteady = async () => {
    const end = performance.now() + MAX_HOLD_MS;
    let last = await nextFrame();
    let before = Infinity;
    for (let steady = 0; steady < STEADY_FRAMES && last < end;) {
        const now = await nextFrame();
        const gap = now - last;
        steady = gap < before * 1.5 ? steady + 1 : 0;
        before = gap;
        last = now;
    }
};

const nextFrame = () =>
    new Promise<number>((resolve) => {
        requestAnimationFrame(resolve);
        // A hidden window has none
        window.setTimeout(() => resolve(Infinity), MAX_HOLD_MS);
    });

const copy = <T extends Element>(node: T) => {
    const clone = copyNode(node) as T;
    clone.querySelectorAll('img').forEach((image) => (image.decoding = 'sync'));
    return clone;
};

// Without the video of a cover, which would load a second time
const copyNode = (node: Node) => {
    const clone = node.cloneNode();
    for (const child of node.childNodes) {
        if (child instanceof Element && child.matches('[data-cover-slot]')) continue;
        clone.appendChild(copyNode(child));
    }
    return clone;
};

const element = (className: string) => {
    const node = document.createElement('div');
    node.className = className;
    return node;
};

const findBands = (page: HTMLElement) => [
    ...page.querySelectorAll<HTMLElement>('[data-genre-band]'),
];

const iconOf = (node: HTMLElement) => node.querySelector<HTMLElement>('[data-genre-icon]');

const poseOf = (cover?: HTMLElement) =>
    (cover?.firstElementChild && getComputedStyle(cover.firstElementChild).transform) || 'none';
