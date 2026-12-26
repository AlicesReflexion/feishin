import { matchPath } from 'react-router';

import styles from './cover-flight.module.css';
import {
    createFlight,
    element,
    expectSharpStill,
    type Flight,
    loadSharpStill,
    measurePlace,
    nextFrame,
    type Place,
} from './flight';
import { createMotion } from './flight-motion';

import { prefetchAlbum } from '/@/renderer/features/albums/api/prefetch-album';
import album from '/@/renderer/features/albums/routes/album-detail-route.module.css';
import { prefetchArtist } from '/@/renderer/features/artists/api/prefetch-artist';
import artist from '/@/renderer/features/artists/routes/album-artist-detail-route.module.css';
import page from '/@/renderer/features/shared/components/animated-page.module.css';
import { isVariousArtists } from '/@/renderer/features/shared/utils';
import { AppRoute } from '/@/renderer/router/routes';
import { whenStill } from '/@/renderer/utils/when-still';

// Carries the cover of a clicked album over to its place on the album page, and back again. The
// album page itself is opened by the link, one frame after takeoff. From there, the cover also flies
// to its place on the page of the artist, once that is open, and back again. The other albums of the
// artist, below the tracks of an album, follow it from and to any page they can be seen on. The portrait
// of an artist flies to their page like a cover. What is said about covers here goes for portraits as well.

// When the pages may start to fade into each other
const REVEAL_MS = 150;
// The motion is drawn for FLIGHT_MS in flight-motion.ts and played faster
const FORTH_MS = 520;
// Over before the page stack takes the other page down
const BACK_MS = 450;
// Where the notes on the album page fade out at the top
const TOP_FADE = 18;
// Before a pointer that only passes by is taken for interest
const HOVER_MS = 80;
// With less time left, the other covers would have to rush
const MIN_FOLLOW_MS = 250;

let prepared: Flight | undefined;
let flight: Flight | undefined;
// Set once the page the flight goes to is the current one
let isOpened = false;
// The flight before, if another page was opened in the middle of it
let overtaken: Flight | undefined;
// Lets the click through that opens the page
let isOpening = false;
let lastPlace: undefined | { key: string; place: Place | undefined };
let front: HTMLElement | undefined;
let hovered: HTMLAnchorElement | undefined;
let cancelHover: (() => void) | undefined;
let isRehearsed = false;
// The tile on each page that a cover last left from, as a page can have several for one album
const origins = new WeakMap<Element, HTMLElement>();

// Before the page of an artist opens from that of an album. Returns what to wait for until then, if
// the cover can fly: it has to know its place as soon as the page is there.
export function beforeArtist(left: HTMLElement, pathname: string) {
    const artistId = getArtistId(pathname);
    const cover = artistId && left.querySelector<HTMLElement>(ARTIST_COVER);
    return cover && canFly(cover) && isInView(cover) ? prefetchArtist(artistId) : undefined;
}

// The pointer has left the pages, or they are gone
export function expectNothing() {
    hovered = undefined;
    cancelHover?.();
    cancelHover = undefined;
}

// Loads what the page of an album or an artist needs once the pointer or the focus rests on a link
// to it
export function expectPage(stack: HTMLElement, target: EventTarget, isPressed = false) {
    const link = findLink(target);
    if (link === hovered && !isPressed) return;
    hovered = link;
    cancelHover?.();
    cancelHover = undefined;
    if (!link) return;
    const load = () => {
        // Answers would arrive in the middle of the motion
        if (!link.isConnected || link.closest('[inert]') || (flight && !isPressed)) return;
        const artwork = findArtwork(link);
        // First in line for a connection, as this takes the server no time
        const albumId = getAlbumId(getPath(link));
        if (albumId) prefetchAlbum(albumId);
        // Only where something can fly to the artist
        const artistId = getArtistId(getPath(link));
        const canFlyAlong = artwork || link.closest('[data-page]')?.querySelector(ARTIST_COVER);
        if (artistId && canFlyAlong) void prefetchArtist(artistId);
        if (artwork) {
            if (isPressed) void loadSharpStill(artwork);
            else {
                cancelHover = expectSharpStill(artwork);
                rehearse(stack, artwork);
            }
        }
    };
    if (isPressed) load();
    else cancelHover = whenStill(HOVER_MS, load);
}

// Ref for the cover on the page of an album or an artist. PageStack may be rebuilding one in the background.
export function landingRef(cover: HTMLElement | null) {
    if (!cover || cover.closest('[inert]') || !flight || flight.cover()) return;
    if (flight.isHeadingHome() || !isLinkTo(flight.tile.closest('a'), cover.dataset.coverOf))
        return;
    const from = flight.tile.closest('[data-page]');
    if (from) origins.set(from, flight.tile);
    flight.arrive(cover);
}

// Ref for the other albums of the artist on the page of an album, in case they are there only after it
// has opened
export function moreRef(more: HTMLElement | null) {
    const page = more?.closest<HTMLElement>('[data-page]:not([inert])');
    if (page && isOpened) void takeAlong(page.parentElement!, page);
}

// Once the current page has changed, with both pages still in the document
export function onPageChange(stack: HTMLElement, pathname: string, isBack: boolean) {
    dropPrepared();
    expectNothing();
    const left = front;
    front = [...stack.children].find((child): child is HTMLElement =>
        child.matches('[data-page]:not([inert])'),
    );
    if (flight) {
        const isFirst = !isOpened;
        isOpened = true;
        if (isFirst) {
            // A page that was kept has had its cover all along
            landingRef(front?.querySelector<HTMLElement>(PAGE_COVER) ?? null);
            if (front) void takeAlong(stack, front);
            return;
        }
        const cover = flight.cover();
        const isHome = front?.contains(flight.tile);
        if (isHome || (cover && front?.contains(cover))) {
            flight.head(!!isHome);
            return;
        }
        overtake();
    }
    const isToArtist = isArtistPage(pathname) && !!left?.querySelector(ARTIST_COVER);
    if (left && (isBack || isToArtist)) flyToTile(stack, left);
}

export function onStackUnmount() {
    front = undefined;
    expectNothing();
}

// Whether a cover is on its way between the pages, or about to be
export const isFlying = () => !!flight;

// Once the current page is on screen and the one before it starts to fade
export const onPageShown = () => overtaken?.fadeAway();

// For the page stack: how much longer the page underneath stays as it is
export const revealDelay = () =>
    flight?.takenOffAt === undefined
        ? 0
        : Math.max(0, flight.takenOffAt + REVEAL_MS - performance.now());

// Before the history goes forward to a page, or back to it from that of an artist, while the one with
// the tile is still the current one. Returns what to wait for until the page is opened, if a cover
// takes off.
export function flyThroughHistory(stack: HTMLElement, pathname: string, isBack: boolean) {
    // The page may not have been on screen yet
    if (!front || Number(getComputedStyle(front).opacity) < 0.5) return undefined;
    const tile = findTile(pathname);
    if (!tile) return undefined;
    // Still on its way back. It turns around once the page is open, unless that has to be rebuilt.
    if (flight?.tile === tile) {
        if (flight.cover()?.isConnected) return undefined;
        isOpened = false;
        flight.leaveAgain();
        return undefined;
    }
    // The page itself, if it was kept. It may be scrolled.
    const cover = stack.querySelector<HTMLElement>(`[data-cover-of="${CSS.escape(pathname)}"]`);
    if (cover && !isInView(cover)) return undefined;
    const place = cover ? measurePlace(cover, stack) : getPlace(stack, tile);
    if (!place) return undefined;
    dropPrepared();
    overtake();
    isOpened = false;
    const duration = isBack ? BACK_MS : FORTH_MS;
    flight = createFlight({ duration, onEnd: forget, place, stack, tile });
    return flight.takeOff();
}

export function prepareFlight(stack: HTMLElement, target: EventTarget) {
    const found = findArtwork(findLink(target));
    // The name below a cover can be clicked while the cover itself is out of view
    const isSeen = found && (found.contains(target as Node) || isInView(found));
    const artwork = isSeen ? found : undefined;
    const place = artwork && getPlace(stack, artwork);
    dropPrepared();
    prepared =
        place && createFlight({ duration: FORTH_MS, onEnd: forget, place, stack, tile: artwork });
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
    if (flight && !isOpened && !flight.isHeadingHome()) return true;
    if (!link || !artwork) return false;
    // The cover was on its way back to the very tile that was clicked
    if (flight?.tile === artwork) {
        isOpened = false;
        flight.leaveAgain();
        openPage(flight, link);
        return true;
    }
    if (prepared?.tile !== artwork || !prepared.fits()) prepareFlight(stack, target);
    const next = prepared;
    if (!next) return false;
    prepared = undefined;
    overtake();
    flight = next;
    isOpened = false;
    void next.takeOff().then(() => openPage(next, link));
    return true;
}

function openPage(from: Flight, link: HTMLAnchorElement) {
    if (flight !== from || from.isHeadingHome()) return;
    if (!link.isConnected) {
        from.cancel();
        return;
    }
    isOpening = true;
    link.click();
    isOpening = false;
}

// Back can be pressed before the next page has replaced the one with the tile
window.addEventListener('popstate', () => {
    if (flight && !isOpened) flight.head(true);
});

function dropPrepared() {
    prepared?.discard();
    prepared = undefined;
}

const dropUnclicked = () => setTimeout(dropPrepared);

const findLink = (target: EventTarget) =>
    target instanceof Element
        ? (target.closest<HTMLAnchorElement>(
              'a[href*="/library/albums/"], a[href*="/library/album-artists/"]',
          ) ?? undefined)
        : undefined;

// The cover on the page of an album, or the portrait on that of an artist. Says which page that is, as
// albums and artists can have the same IDs.
const PAGE_COVER = '[data-cover-of]';

// On the page of an album by a single artist. Compilations lead to a page of their own instead.
const ARTIST_COVER = '[data-cover-of^="/library/albums/"]:not([data-compilation])';

const PORTRAIT = '[data-portrait]';

// Where a link goes inside the app
const getPath = (link: HTMLAnchorElement) => link.hash.slice(1);

const getId = (id?: string) => id && decodeURIComponent(id);

const getAlbumId = (pathname: string) =>
    getId(matchPath(AppRoute.LIBRARY_ALBUMS_DETAIL, pathname)?.params.albumId);

const getArtistId = (pathname: string) =>
    getId(matchPath(AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, pathname)?.params.albumArtistId);

// Any one that a page links to
export function findArtist(page: HTMLElement) {
    const links = page.querySelectorAll<HTMLAnchorElement>(
        '[data-shown] a[href*="/library/album-artists/"]',
    );
    // That page only leads on to the compilations
    const link = [...links].find(({ textContent }) => !isVariousArtists(textContent));
    const id = link && getArtistId(getPath(link));
    return id ? { id, pathname: getPath(link) } : undefined;
}

export const isArtistPage = (pathname: string) => !!getArtistId(pathname);

const isLinkTo = (link: HTMLAnchorElement | null, pathname?: string) =>
    !!pathname && !!link && getPath(link) === pathname;

// Blurred covers fade with their page instead, because growing one would thin out its blur
const canFly = (artwork: HTMLElement) =>
    'moveBefore' in Element.prototype &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
    // Its image may not be there yet
    !artwork.closest('[data-censored]') &&
    !artwork.querySelector('[data-censored]') &&
    [...artwork.querySelectorAll('img')].every(
        (image) => getComputedStyle(image).filter === 'none',
    );

const findArtwork = (link: HTMLElement | undefined) => {
    // The title of a record on the artist page is a link of its own, next to the cover
    const holder = link?.closest('[data-album-record]') ?? link;
    const artwork = holder?.querySelector<HTMLElement>(`[style*="--album-pose"], ${PORTRAIT}`);
    return artwork && canFly(artwork) ? artwork : undefined;
};

function copyAlbumPage(parent: HTMLElement) {
    const layout = element(album.layout, parent);
    const scrollArea = element('', layout);
    scrollArea.style.cssText = 'flex: 1; min-height: 0';
    const spread = element(album.spread, scrollArea);
    const cover = element(album.cover, element(album.sleeve, element(album.notes, spread)));
    element(album.tracks, spread);
    return cover;
}

function copyArtistPage(parent: HTMLElement) {
    const layout = element(artist.layout, parent);
    element(artist.back, layout);
    const banner = element(artist.banner, element(artist.page, element(artist.scroll, layout)));
    return element(artist.portrait, banner);
}

// For the other albums of the artist on the page of an album that can be seen on another page too
function createFollowers(
    stack: HTMLElement,
    albumPage: HTMLElement,
    tilePage: HTMLElement,
    duration: number,
    isToTile: boolean,
) {
    const links = albumPage.querySelectorAll<HTMLAnchorElement>('[data-more-from] a');
    const covers = [...links].flatMap((link) => {
        const cover = findArtwork(link);
        const tile = cover && isInView(cover) && findTile(getPath(link), tilePage);
        // Another card may still be on its way to one of them
        if (!tile || [cover, tile].some(({ style }) => style.visibility === 'hidden')) return [];
        const [from, to] = [cover.getBoundingClientRect(), tile.getBoundingClientRect()];
        const distance = { x: Math.abs(to.x - from.x), y: Math.abs(to.y - from.y) };
        return [{ cover, distance, place: measurePlace(cover, stack), tile }];
    });
    if (!covers.length) return [];
    // One for all of them, so that they stay together
    const motion = createMotion(
        Math.max(...covers.map(({ distance }) => distance.x)),
        Math.max(...covers.map(({ distance }) => distance.y)),
    );
    return covers.map(({ cover, place, tile }) =>
        createFlight({
            cover: isToTile ? cover : undefined,
            duration,
            following: { landing: cover, motion },
            place,
            stack,
            tile,
        }),
    );
}

// Where the page is going to put its cover. The empty copy of its layout is the only way to know
// before the page exists. A long name can still push a portrait down, which the flight corrects.
function findPlace(stack: HTMLElement, isPortrait: boolean): Place | undefined {
    const probe = element(styles.probe, stack);
    const cover = (isPortrait ? copyArtistPage : copyAlbumPage)(element(page.animatedPage, probe));
    const place = measurePlace(cover, stack);
    // Narrow windows show no cover
    const isShown = cover.offsetWidth > 0;
    probe.remove();
    return isShown ? place : undefined;
}

// The tile that leads to a page on the current one: the one that was clicked, or another one if the page was
// rebuilt
function findTile(pathname?: string, page = front) {
    const origin = page && origins.get(page);
    if (origin && page?.contains(origin) && isLinkTo(origin.closest('a'), pathname)) {
        return canFly(origin) && isInView(origin) ? origin : undefined;
    }
    return [...(page?.querySelectorAll<HTMLAnchorElement>('a[href*="/library/album"]') ?? [])]
        .filter((link) => isLinkTo(link, pathname))
        .map(findArtwork)
        .find((artwork) => artwork && isInView(artwork));
}

// From the page of an album or an artist to a tile on the page that is the current one now
function flyToTile(stack: HTMLElement, left: HTMLElement) {
    const cover = left.querySelector<HTMLElement>(PAGE_COVER);
    // It may not have been on screen yet
    if (!cover || Number(getComputedStyle(left).opacity) < 0.5) return;
    const tile = canFly(cover) && isInView(cover) && findTile(cover.dataset.coverOf);
    if (!tile) return;
    const place = measurePlace(cover, stack);
    isOpened = true;
    const followers = createFollowers(stack, left, front!, BACK_MS, true);
    flight = createFlight({ cover, duration: BACK_MS, onEnd: forget, place, stack, tile });
    void flight.takeOff();
    flight.join(followers);
}

function forget(ended: Flight) {
    if (flight === ended) flight = undefined;
    if (overtaken === ended) overtaken = undefined;
}

function getPlace(stack: HTMLElement, tile: HTMLElement) {
    const isPortrait = tile.matches(PORTRAIT);
    const key = [isPortrait, stack.clientWidth, stack.clientHeight, devicePixelRatio].join();
    if (lastPlace?.key !== key) lastPlace = { key, place: findPlace(stack, isPortrait) };
    return lastPlace.place;
}

// Whether all of it can be seen, except for a part below the edge of the window
function isInView(artwork: HTMLElement) {
    if (!artwork.offsetWidth || getComputedStyle(artwork).visibility === 'hidden') return false;
    const { bottom, left, right, top } = artwork.getBoundingClientRect();
    let node = artwork.parentElement;
    for (; node && !node.matches('[data-page]'); node = node.parentElement) {
        const { maskImage, overflowY } = getComputedStyle(node);
        if (overflowY !== 'auto' && overflowY !== 'scroll') continue;
        const box = node.getBoundingClientRect();
        const edge = box.top + (maskImage === 'none' ? 0 : TOP_FADE);
        if (top < edge - 1 || left < box.left - 1 || right > box.right + 1) return false;
        if ((top + bottom) / 2 > box.bottom) return false;
    }
    // A page that was just rendered has no scroll container yet
    return !node || (top + bottom) / 2 <= node.getBoundingClientRect().bottom;
}

function overtake() {
    // Never more than two at once
    overtaken?.retire();
    overtaken = flight;
    flight = undefined;
}

function rehearse(stack: HTMLElement, tile: HTMLElement) {
    const video = tile.querySelector<HTMLVideoElement>('[data-playing] > video');
    const place = !isRehearsed && video && getPlace(stack, tile);
    if (!place) return;
    isRehearsed = true;
    void createFlight({ duration: FORTH_MS, onEnd: forget, place, stack, tile }).rehearse(video);
}

// The other albums of the artist go to their places below the tracks. Those are only known once the page
// is there, so they take off after the cover of the album, and land together with it.
async function takeAlong(stack: HTMLElement, albumPage: HTMLElement) {
    const lead = flight;
    const left = lead?.tile.closest<HTMLElement>('[data-page]');
    // By then the page has its layout
    await nextFrame();
    await nextFrame();
    if (!lead || !left || lead !== flight || lead.isHeadingHome()) return;
    const duration = lead.remaining();
    // On a page that has faded for longer, they would light up again
    if (duration < MIN_FOLLOW_MS || Number(getComputedStyle(left).opacity) < 0.7) return;
    lead.join(createFollowers(stack, albumPage, left, duration, false));
}
