import { CSSProperties, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './piece-rooms.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { RoomPieces } from '/@/renderer/features/classical/components/room-pieces';
import { BoardChoice } from '/@/renderer/features/classical/hooks/use-piece-choice';
import { HEADER_HEIGHT, layOutBoard } from '/@/renderer/features/classical/utils/board-layout';
import { Person } from '/@/renderer/features/classical/utils/board-people';
import { measurePrint } from '/@/renderer/features/classical/utils/measure-print';
import { getPersonLink } from '/@/renderer/features/classical/utils/person-link';
import { getLife } from '/@/renderer/features/classical/utils/piece-facts';
import { Period, PieceChoice, SortedPiece } from '/@/renderer/features/classical/utils/piece-kinds';
import { Place } from '/@/renderer/features/classical/utils/room-layout';
import { LibraryItem } from '/@/shared/types/domain-types';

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
    const { id } = person.composer;
    // Whoever leaves does so from where they were
    const [last, setLast] = useState(place);
    if (place && place !== last) setLast(place);
    const at = place ?? last;
    if (!at) return null;

    return (
        <Link
            {...getPersonLink(person, choice)}
            className={styles.composer}
            data-gone={!place || undefined}
            data-hover={`composer:${id}`}
            data-lit={isLit || undefined}
            style={
                {
                    '--face': at.size / FACE_SIZE,
                    '--name': at.fontSize / NAME_SIZE,
                    '--tone': `var(--tone-${person.period})`,
                    transform: `translate(${at.x}px, ${at.y}px)`,
                } as CSSProperties
            }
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
    // The pieces of each composer that match the form and the players
    chosen: Map<string, SortedPiece[]>;
    // The piece on the card below
    currentId?: string;
    // What the card leaves free
    height: number;
    // The composers to look at, while the pointer is on something that they wrote
    lit?: Set<string>;
    onChoose: (period: Period) => void;
    people: Person[];
    width: number;
}

// Six rooms, one for each period, with everybody in the one of their time
export const PieceRooms = memo(
    ({ choice, chosen, currentId, height, lit, onChoose, people, width }: PieceRoomsProps) => {
        const { t } = useTranslation();
        const { form, period: open, players } = choice;
        const hasChoice = !!form || !!players;

        const { places, rooms, texts } = useMemo(
            () =>
                layOutBoard({
                    chosen,
                    getLife: ({ composer }) => getLife(composer, t) ?? '',
                    getTitle: (period) => t(`page.classical.periods.${period}`),
                    hasPieces: hasChoice,
                    height,
                    measure: measurePrint,
                    open,
                    people,
                    width,
                }),
            [chosen, hasChoice, height, open, people, t, width],
        );

        // Only what they have to know, as there can be hundreds of them
        const pieceChoice = useMemo(() => ({ form, players }), [form, players]);
        const getLink = useCallback(
            (id: string) =>
                getPersonLink(
                    people.find(({ composer }) => composer.id === id)!,
                    pieceChoice,
                ),
            [people, pieceChoice],
        );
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
                    <RoomPieces
                        choiceKey={`${form} ${players} ${open}`}
                        currentId={currentId}
                        getLink={getLink}
                        lit={lit}
                        texts={texts}
                    />
                </div>
            </div>
        );
    },
);
