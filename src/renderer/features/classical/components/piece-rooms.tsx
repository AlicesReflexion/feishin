import {
    CSSProperties,
    memo,
    useCallback,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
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
import { useSavedScroll } from '/@/renderer/features/shared/hooks/use-saved-scroll';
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
    // How much of the height the card takes
    covered: number;
    // The piece on the card below
    currentId?: string;
    height: number;
    // The composers to look at, while the pointer is on something that they wrote
    lit?: Set<string>;
    onChoose: (period: Period) => void;
    people: Person[];
    width: number;
}

// Six rooms, one for each period, with everybody in the one of their time
export const PieceRooms = memo(
    ({
        choice,
        chosen,
        covered,
        currentId,
        height,
        lit,
        onChoose,
        people,
        width,
    }: PieceRoomsProps) => {
        const { t } = useTranslation();
        const { form, key, period: open, players } = choice;
        const hasChoice = !!form || !!key || !!players;
        // A change of it is what moves everybody
        const choiceKey = [form, key, players, open].join();

        const { bottom, places, rooms, texts } = useMemo(
            () =>
                layOutBoard({
                    chosen,
                    getLife: ({ composer }) => getLife(composer, t) ?? '',
                    getTitle: (period) => t(`page.classical.periods.${period}`),
                    hasPieces: hasChoice,
                    height: height - covered,
                    measure: measurePrint,
                    open,
                    people,
                    width,
                }),
            [chosen, covered, hasChoice, height, open, people, t, width],
        );

        // Only what they have to know, as there can be hundreds of them
        const pieceChoice = useMemo(() => ({ form, key, players }), [form, key, players]);
        const getLink = useCallback(
            (id: string) =>
                getPersonLink(
                    people.find(({ composer }) => composer.id === id)!,
                    pieceChoice,
                ),
            [people, pieceChoice],
        );
        const scroller = useRef<HTMLDivElement>(null);
        const saveScroll = useSavedScroll('rooms');
        const attach = useCallback(
            (node: HTMLDivElement | null) => {
                scroller.current = node;
                return saveScroll(node);
            },
            [saveScroll],
        );
        const scrollTop = useRef(0);
        const layer = useRef<HTMLDivElement>(null);
        useLayoutEffect(() => {
            const top = scrollTop.current;
            if (!top) return;
            // Everybody walks from where they were on the screen
            scroller.current!.scrollTop = scrollTop.current = 0;
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            layer.current!.animate(
                [{ transform: `translateY(${-top}px)` }, { transform: 'none' }],
                {
                    duration: 450,
                    easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
                },
            );
        }, [choice]);

        return (
            <div
                className={styles.scroller}
                data-dim={!!lit || undefined}
                onScroll={({ currentTarget }) => {
                    scrollTop.current = currentTarget.scrollTop;
                }}
                ref={attach}
            >
                <div className={styles.headers}>
                    {rooms.map(({ from, id, isEmpty, isSlim, left, name, nameSize, to, width }) => (
                        <button
                            aria-pressed={id === open}
                            className={styles.header}
                            data-empty={isEmpty || undefined}
                            data-slim={isSlim || undefined}
                            disabled={!people.some(({ period }) => period === id)}
                            key={id}
                            onClick={() => onChoose(id)}
                            style={
                                {
                                    '--tone': `var(--tone-${id})`,
                                    height: isSlim ? height : HEADER_HEIGHT,
                                    left,
                                    width,
                                } as CSSProperties
                            }
                            type="button"
                        >
                            <span className={styles.title}>
                                <span style={{ fontSize: nameSize }}>{name}</span>
                                <small>
                                    {to
                                        ? t('page.classical.life', { born: from, died: to })
                                        : t('page.classical.toThisDay')}
                                </small>
                            </span>
                            <span aria-hidden className={styles.spine}>
                                {name}
                            </span>
                        </button>
                    ))}
                </div>
                <div style={{ height: Math.max(height, bottom + covered) }}>
                    {rooms.map(({ hiddenCount, id, left, moreY, width }) => (
                        <div
                            className={styles.room}
                            key={id}
                            style={{ '--tone': `var(--tone-${id})`, left, width } as CSSProperties}
                        >
                            {hiddenCount > 0 && (
                                <button
                                    className={styles.more}
                                    key={choiceKey}
                                    onClick={() => onChoose(id)}
                                    style={{ top: moreY }}
                                    type="button"
                                >
                                    {t('page.classical.andMore', { count: hiddenCount })}
                                </button>
                            )}
                        </div>
                    ))}
                    <div className={styles.people} ref={layer}>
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
                            choiceKey={choiceKey}
                            currentId={currentId}
                            getLink={getLink}
                            lit={lit}
                            texts={texts}
                        />
                    </div>
                </div>
            </div>
        );
    },
);
