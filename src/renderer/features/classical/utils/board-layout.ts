import type { Person } from '/@/renderer/features/classical/utils/board-people';
import type { SortedPiece } from '/@/renderer/features/classical/utils/piece-kinds';

import sum from 'lodash/sum';

import { Period, PERIODS } from '/@/renderer/features/classical/utils/piece-kinds';
import {
    getRoomWidths,
    Measure,
    Place,
    placeSeats,
    seatPeople,
} from '/@/renderer/features/classical/utils/room-layout';
import {
    canHavePieces,
    PIECE_CAPS,
    PieceText,
    placePieces,
} from '/@/renderer/features/classical/utils/room-pieces';

export const HEADER_HEIGHT = 54;
const HEADER_FONT_SIZE = 19;
const HEADER_PADDING = 14;
// Around the people in a room
const [TOP, SIDE, BOTTOM] = [14, 8, 10];
// Names of pieces have to be read, from the same line
const MIN_WIDTH_WITH_PIECES = 168;
const PIECES_LEFT = 16;

interface BoardSpace {
    // The pieces of each composer that match the form and the players
    chosen: Map<string, SortedPiece[]>;
    getLife: (person: Person) => string;
    getTitle: (period: Period) => string;
    // Whether they are shown if there is space
    hasPieces: boolean;
    height: number;
    measure: Measure;
    open?: Period;
    people: Person[];
    width: number;
}

// Where the rooms are, and everything in them
export const layOutBoard = (space: BoardSpace) => {
    const { chosen, getLife, getTitle, hasPieces, height, measure, open, people, width } = space;
    const isClosed = (id: Period) => !!open && id !== open;
    const inRooms = PERIODS.map(({ id }) =>
        people.filter(({ composer, period }) => period === id && chosen.has(composer.id)),
    );
    // Those in a closed room are not there, but it is not empty
    const shown = inRooms.map((all, i) => (isClosed(PERIODS[i].id) ? [] : all));
    const widths = getRoomWidths(
        shown.map((all) => all.length),
        width,
        hasPieces ? MIN_WIDTH_WITH_PIECES : undefined,
    );
    const lefts = widths.map((_, i) => sum(widths.slice(0, i)));
    const free = height - HEADER_HEIGHT - TOP - BOTTOM;

    // All rooms have the same: pieces if there is space for them everywhere, or else only people
    const boxes = widths.map((roomWidth, i) => ({
        height: free,
        left: lefts[i] + PIECES_LEFT,
        top: HEADER_HEIGHT + TOP,
        width: roomWidth - PIECES_LEFT - SIDE,
    }));
    const canHaveAll =
        hasPieces && shown.every((all, i) => !all.length || canHavePieces(all.length, boxes[i]));
    const placeAll = (cap: number) => {
        const placed: NonNullable<ReturnType<typeof placePieces>>[] = [];
        for (const [i, all] of shown.entries()) {
            if (!all.length) continue;
            const withPieces = all.map((person) => ({
                entries: chosen.get(person.composer.id)!,
                life: getLife(person),
                person,
            }));
            const room = placePieces(withPieces, cap, boxes[i], measure);
            if (!room) return null;
            placed.push(room);
        }
        return placed;
    };
    let placed: ReturnType<typeof placeAll> = null;
    for (const cap of canHaveAll ? PIECE_CAPS : []) placed ??= placeAll(cap);

    const places = new Map<string, Place>(
        placed?.flatMap(({ places }) => places.map(({ id, place }) => [id, place])),
    );
    let bottom = 0;
    const texts: PieceText[] = placed?.flatMap(({ texts }) => texts) ?? [];
    const rooms = PERIODS.map((period, i) => {
        const room = { ...period, left: lefts[i], width: widths[i] };
        const isSlim = !shown[i].length;
        const name = getTitle(period.id);
        const nameSize = Math.min(
            HEADER_FONT_SIZE,
            ((room.width - HEADER_PADDING * 2) / measure(name, 1)) * (isSlim ? Infinity : 1),
        );
        const about = { ...room, isEmpty: !inRooms[i].length, isSlim, name, nameSize };
        if (isSlim || placed) return { ...about, hiddenCount: 0, moreY: 0 };
        const box = {
            height: free,
            left: room.left + SIDE,
            top: HEADER_HEIGHT + TOP,
            width: room.width - SIDE * 2,
        };
        const all = shown[i].map(({ composer: { id }, name }) => ({
            count: chosen.get(id)!.length,
            id,
            name,
        }));
        let seating = seatPeople(all, box, measure);
        // An opened room scrolls instead of leaving somebody out
        if (open && seating.hidden.length) {
            seating = seatPeople(all, { ...box, height: Infinity }, measure);
        }
        const seats = placeSeats(seating, box, measure);
        bottom = Math.max(bottom, seats.bottom + BOTTOM);
        for (const { person, place } of seats.places) places.set(person.id, place);
        return { ...about, hiddenCount: seating.hidden.length, moreY: seats.bottom };
    });
    return { bottom, places, rooms, texts };
};
