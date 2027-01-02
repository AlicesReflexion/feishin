import sum from 'lodash/sum';
import { CSSProperties, memo, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './piece-rooms.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { BoardChoice } from '/@/renderer/features/classical/hooks/use-piece-choice';
import { Person } from '/@/renderer/features/classical/utils/board-people';
import { measurePrint } from '/@/renderer/features/classical/utils/measure-print';
import { Period, PERIODS, PieceChoice } from '/@/renderer/features/classical/utils/piece-kinds';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import {
    getRoomWidths,
    Place,
    placeSeats,
    seatPeople,
} from '/@/renderer/features/classical/utils/room-layout';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { LibraryItem } from '/@/shared/types/domain-types';

const HEADER_HEIGHT = 54;
const HEADER_FONT_SIZE = 19;
const HEADER_PADDING = 14;
// Around the people in a room
const [TOP, SIDE, BOTTOM] = [14, 8, 10];
// What faces and names are drawn at, before they are scaled to their place
const FACE_SIZE = 100;
const NAME_SIZE = 16;

const Face = memo(({ person }: { person: Person }) => {
    const { artist } = person.composer;
    const [hasFailed, setHasFailed] = useState(false);

    return (
        <span className={styles.face} data-portrait={(artist?.imageId && !hasFailed) || undefined}>
            {artist?.imageId && !hasFailed ? (
                <ItemImage
                    enableViewport={false}
                    id={artist.imageId}
                    includeLoader={false}
                    itemType={LibraryItem.ALBUM_ARTIST}
                    onError={() => setHasFailed(true)}
                    serverId={artist._serverId}
                    src={artist.imageUrl}
                    type="itemCard"
                />
            ) : (
                <span className={styles.letter}>{person.name[0]}</span>
            )}
        </span>
    );
});

interface ComposerProps {
    choice: PieceChoice;
    isLit: boolean;
    person: Person;
    // None if there is no space, or nothing of what was chosen
    place?: Place;
}

const Composer = memo(({ choice, isLit, person, place }: ComposerProps) => {
    const { artist, id } = person.composer;
    // Whoever leaves does so from where they were
    const [last, setLast] = useState(place);
    if (place && place !== last) setLast(place);
    const at = place ?? last;
    if (!at) return null;
    const hasChoice = !!choice.form || !!choice.players;

    return (
        <Link
            className={styles.composer}
            data-gone={!place || undefined}
            data-hover={`composer:${id}`}
            data-lit={isLit || undefined}
            state={artist && { item: artist, pieces: hasChoice ? choice : undefined }}
            style={
                {
                    '--face': at.size / FACE_SIZE,
                    '--name': at.fontSize / NAME_SIZE,
                    '--tone': `var(--tone-${person.period})`,
                    transform: `translate(${at.x}px, ${at.y}px)`,
                } as CSSProperties
            }
            // Without a page of their own, as they are only in the name of several
            to={artist ? artistPath(artist.id) : piecePath(person.topPiece.id)}
        >
            <Face person={person} />
            <span
                className={styles.name}
                style={{ transform: `translate(${at.nameX}px, ${at.nameY}px) scale(var(--name))` }}
            >
                {person.name}
            </span>
        </Link>
    );
});

interface PieceRoomsProps {
    choice: BoardChoice;
    // How many pieces of a composer match the form and the players
    counts: Map<string, number>;
    height: number;
    // The composers to look at, while the pointer is on something that they wrote
    lit?: Set<string>;
    onChoose: (period: Period) => void;
    people: Person[];
    width: number;
}

// Six rooms, one for each period, with everybody in the one of their time
export const PieceRooms = memo(
    ({ choice, counts, height, lit, onChoose, people, width }: PieceRoomsProps) => {
        const { t } = useTranslation();
        const { form, period: open, players } = choice;

        const { places, rooms } = useMemo(() => {
            const inRooms = PERIODS.map(({ id }) =>
                people.filter(({ composer, period }) => period === id && counts.has(composer.id)),
            );
            const widths = getRoomWidths(
                inRooms.map((all, i) => (open && PERIODS[i].id !== open ? 0 : all.length)),
                width,
            );
            const places = new Map<string, Place>();
            const rooms = PERIODS.map((period, i) => {
                const left = sum(widths.slice(0, i));
                const room = { ...period, left, width: widths[i] };
                const isSlim = (!!open && period.id !== open) || !inRooms[i].length;
                const name = t(`page.classical.periods.${period.id}`);
                const space = room.width - HEADER_PADDING * 2;
                const nameSize = Math.min(
                    HEADER_FONT_SIZE,
                    (space / measurePrint(name, 1)) * (isSlim ? Infinity : 1),
                );
                const about = { ...room, isEmpty: !inRooms[i].length, isSlim, name, nameSize };
                if (isSlim) return { ...about, hiddenCount: 0, moreY: 0 };
                const seating = seatPeople(
                    inRooms[i].map((person) => ({
                        count: counts.get(person.composer.id)!,
                        id: person.composer.id,
                        name: person.name,
                    })),
                    { height: height - HEADER_HEIGHT - TOP - BOTTOM, width: room.width - SIDE * 2 },
                    measurePrint,
                );
                const box = {
                    left: room.left + SIDE,
                    top: HEADER_HEIGHT + TOP,
                    width: room.width - SIDE * 2,
                };
                const seats = placeSeats(seating, box, measurePrint);
                for (const { person, place } of seats.places) places.set(person.id, place);
                return { ...about, hiddenCount: seating.hidden.length, moreY: seats.bottom };
            });
            return { places, rooms };
        }, [counts, height, open, people, t, width]);

        // Only what they have to know, as there can be hundreds of them
        const pieceChoice = useMemo(() => ({ form, players }), [form, players]);
        const scroller = useRef<HTMLDivElement>(null);
        useEffect(() => {
            scroller.current?.scrollTo({ top: 0 });
        }, [choice]);

        return (
            <div className={styles.scroller} data-dim={!!lit || undefined} ref={scroller}>
                {rooms.map((room) => {
                    const { from, id, isEmpty, isSlim, left, name, nameSize, to, width } = room;
                    const years = to
                        ? t('page.classical.life', { born: from, died: to })
                        : t('page.classical.toThisDay');
                    return (
                        <section
                            className={styles.room}
                            data-slim={isSlim || undefined}
                            key={id}
                            style={{ '--tone': `var(--tone-${id})`, left, width } as CSSProperties}
                        >
                            <button
                                aria-pressed={id === open}
                                className={styles.header}
                                data-empty={isEmpty || undefined}
                                disabled={!people.some(({ period }) => period === id)}
                                onClick={() => onChoose(id)}
                                style={{ height: isSlim ? height : HEADER_HEIGHT }}
                                type="button"
                            >
                                <span className={styles.title}>
                                    <span style={{ fontSize: nameSize }}>{name}</span>
                                    <small>{years}</small>
                                </span>
                                <span aria-hidden className={styles.spine}>
                                    {name}
                                </span>
                            </button>
                            {room.hiddenCount > 0 && (
                                <button
                                    className={styles.more}
                                    key={`${form} ${players} ${open}`}
                                    onClick={() => onChoose(id)}
                                    style={{ top: room.moreY }}
                                    type="button"
                                >
                                    {t('page.classical.andMore', { count: room.hiddenCount })}
                                </button>
                            )}
                        </section>
                    );
                })}
                <div className={styles.people}>
                    {people.map((person) => (
                        <Composer
                            choice={pieceChoice}
                            isLit={!!lit?.has(person.composer.id)}
                            key={person.composer.id}
                            person={person}
                            place={places.get(person.composer.id)}
                        />
                    ))}
                </div>
            </div>
        );
    },
);
