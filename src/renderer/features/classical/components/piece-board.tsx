import countBy from 'lodash/countBy';
import groupBy from 'lodash/groupBy';
import maxBy from 'lodash/maxBy';
import orderBy from 'lodash/orderBy';
import { SyntheticEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './piece-board.module.css';

import { PieceCard } from '/@/renderer/features/classical/components/piece-card';
import { LINE_HEIGHT, PieceForms } from '/@/renderer/features/classical/components/piece-forms';
import { PieceKeys } from '/@/renderer/features/classical/components/piece-keys';
import { PieceRooms } from '/@/renderer/features/classical/components/piece-rooms';
import { PieceStages } from '/@/renderer/features/classical/components/piece-stages';
import { BoardChoice, usePieceChoice } from '/@/renderer/features/classical/hooks/use-piece-choice';
import { getPeople } from '/@/renderer/features/classical/utils/board-people';
import { getKeyId, KeyId } from '/@/renderer/features/classical/utils/keys';
import { loadPrint } from '/@/renderer/features/classical/utils/measure-print';
import { Form, isChosen, SortedPiece } from '/@/renderer/features/classical/utils/piece-kinds';
import { whenStill } from '/@/renderer/utils/when-still';
import { useElementSize } from '/@/shared/hooks/use-element-size';

const WORDS_MARGIN = 36;
// The keys are only there if there is space for them beside the stages and the words
const MIN_SIZE_WITH_KEYS = { height: 740, width: 1350 };
const KEYS_WIDTH = 180;
const CARD_HEIGHT = 112;
// On the way to the card, the pointer passes other pieces
const CARD_DELAY_MS = 80;

const getKeys = (entries: SortedPiece[]) =>
    new Set<KeyId>(entries.flatMap(({ piece }) => getKeyId(piece.key) ?? []));

const matches = (entry: SortedPiece, choice: BoardChoice) =>
    isChosen(entry, choice) && (!choice.period || entry.period === choice.period);

// Who wrote what the library has, by when they lived. Who plays, the forms and the keys narrow it down.
export const PieceBoard = ({ entries }: { entries: SortedPiece[] }) => {
    const { t } = useTranslation();
    // What the pointer is on, like "form:nocturnes"
    const [hovered, setHovered] = useState<string>();
    const rooms = useElementSize();
    const { height, width } = rooms;
    const board = useElementSize();
    const hasKeys = width >= MIN_SIZE_WITH_KEYS.width && board.height >= MIN_SIZE_WITH_KEYS.height;
    const [saved, setChoice] = usePieceChoice();
    // A key only counts while the circle is there to show it
    const choice = useMemo(
        () => (hasKeys || !saved.key ? saved : { ...saved, key: undefined }),
        [hasKeys, saved],
    );
    const { form, key, period, players } = choice;
    const [layout, setLayout] = useState({ choice, height, isStill: true, width });
    if (layout.choice !== choice || layout.height !== height || layout.width !== width) {
        setLayout({ choice, height, isStill: layout.choice === choice, width });
    }

    // The top is higher with them, which the words make use of
    const lines = hasKeys ? 3 : 2;
    const wordsWidth = width - WORDS_MARGIN * 2 - (hasKeys ? KEYS_WIDTH : 0);

    const people = useMemo(() => getPeople(entries), [entries]);
    const allForms = useMemo(() => [...new Set(entries.map((entry) => entry.form))], [entries]);
    const allPlayers = useMemo(() => new Set(entries.map((entry) => entry.players)), [entries]);
    const allKeys = useMemo(() => getKeys(entries), [entries]);

    // Everything is placed by how wide its text is
    const [isReady, setIsReady] = useState(false);
    useEffect(() => {
        let isCurrent = true;
        const names = people.map(({ name }) => name).join('');
        // Without the font, the next one is measured
        void loadPrint(names)
            .catch(() => undefined)
            .then(() => isCurrent && setIsReady(true));
        return () => {
            isCurrent = false;
        };
    }, [people]);

    const choose = useCallback(
        (change: BoardChoice) => {
            const next = { ...choice, ...change };
            // What was asked for last counts, even if there is nothing of it in the rest
            setChoice(entries.some((entry) => matches(entry, next)) ? next : change);
            setHovered(undefined);
        },
        [choice, entries, setChoice],
    );
    const chooseForm = useCallback(
        (next: Form) => choose({ form: next === form ? undefined : next }),
        [choose, form],
    );
    const chooseKey = useCallback(
        (next: KeyId) => choose({ key: next === key ? undefined : next }),
        [choose, key],
    );
    const choosePlayers = useCallback(
        (next: SortedPiece['players']) => choose({ players: next === players ? undefined : next }),
        [choose, players],
    );
    const choosePeriod = useCallback(
        (next: SortedPiece['period']) => choose({ period: next === period ? undefined : next }),
        [choose, period],
    );
    const chooseEverything = useCallback(() => {
        setChoice({});
        setHovered(undefined);
    }, [setChoice]);

    const possibleForms = useMemo(() => {
        const found = entries.filter((entry) => matches(entry, { key, period, players }));
        const counts = countBy(found, 'form');
        return orderBy(Object.keys(counts) as Form[], (id) => counts[id], 'desc');
    }, [entries, key, period, players]);
    const possiblePlayers = useMemo(
        () =>
            new Set(
                entries
                    .filter((entry) => matches(entry, { form, key, period }))
                    .map((entry) => entry.players),
            ),
        [entries, form, key, period],
    );
    const keyCounts = useMemo(() => {
        const found = entries.filter((entry) => matches(entry, { form, period, players }));
        return countBy(found, ({ piece }) => getKeyId(piece.key));
    }, [entries, form, period, players]);
    const chosen = useMemo(() => {
        const found = entries.filter((entry) => isChosen(entry, { form, key, players }));
        return new Map(Object.entries(groupBy(found, ({ composer }) => composer.id)));
    }, [entries, form, key, players]);

    // The card is about the piece the pointer was on last, or the one with the most recordings
    const hasCard = !!form || !!key || !!players;
    const [pointedId, setPointedId] = useState<string>();
    const entry = useMemo(() => {
        if (!hasCard) return undefined;
        const found = entries.filter((entry) => matches(entry, { form, key, period, players }));
        return (
            found.find(({ piece }) => piece.id === pointedId) ??
            maxBy(found, ({ piece }) => piece.recordingCount)
        );
    }, [entries, form, hasCard, key, period, players, pointedId]);
    // It leaves with what was on it
    const [lastEntry, setLastEntry] = useState(entry);
    if (entry && entry !== lastEntry) setLastEntry(entry);
    const composerName = people.find(
        ({ composer }) => composer.id === lastEntry?.composer.id,
    )?.name;
    const cancelPoint = useRef<() => void>(undefined);
    useEffect(() => () => cancelPoint.current?.(), []);

    const { litForms, litKeys, litPeople, litPlayers } = useMemo(() => {
        const [kind, id] = hovered?.split(':', 2) ?? [];
        if (kind === 'composer') {
            const own = entries.filter(({ composer }) => composer.id === id);
            return {
                litForms: new Set<string>(own.map((entry) => entry.form)),
                litKeys: getKeys(own),
                litPlayers: new Set<string>(own.map((entry) => entry.players)),
            };
        }
        if (!kind || [form, key, players].includes(id)) return {};
        const next = { ...choice, [kind]: id };
        const found = entries.filter((entry) => matches(entry, next));
        // It would start over
        if (!found.length) return {};
        return { litPeople: new Set(found.map(({ composer }) => composer.id)) };
    }, [choice, entries, form, hovered, key, players]);

    const onHover = ({ target }: SyntheticEvent) => {
        const next = (target as Element).closest<HTMLElement>('[data-hover]')?.dataset.hover;
        cancelPoint.current?.();
        const [kind, id] = next?.split(':', 2) ?? [];
        // A piece only changes the card
        setHovered(kind === 'piece' ? undefined : next);
        if (kind === 'piece') {
            cancelPoint.current = whenStill(CARD_DELAY_MS, () => setPointedId(id));
        }
    };

    return (
        <div
            className={styles.board}
            data-keys={hasKeys || undefined}
            // Whoever moves does so at once while the window is resized
            data-still={layout.isStill || undefined}
            onBlur={() => setHovered(undefined)}
            onFocus={onHover}
            onPointerLeave={() => setHovered(undefined)}
            onPointerOver={onHover}
            ref={board.ref}
        >
            <h1 className={styles.heading}>{t('page.sidebar.pieces')}</h1>
            {hasKeys && (
                <PieceKeys
                    all={allKeys}
                    chosen={key}
                    counts={keyCounts}
                    hovered={hovered?.startsWith('key:') ? hovered.slice(4) : undefined}
                    lit={litKeys}
                    onChoose={chooseKey}
                />
            )}
            <PieceStages
                all={allPlayers}
                chosen={players}
                lit={litPlayers}
                onChoose={choosePlayers}
                possible={possiblePlayers}
            />
            <div className={styles.forms} style={{ height: lines * LINE_HEIGHT }}>
                {isReady && rooms.width > 0 && (
                    <PieceForms
                        all={allForms}
                        chosen={form}
                        isEverything={!form && !key && !period && !players}
                        lines={lines}
                        lit={litForms}
                        onChoose={chooseForm}
                        onEverything={chooseEverything}
                        possible={possibleForms}
                        width={wordsWidth}
                    />
                )}
            </div>
            <div className={styles.rooms} ref={rooms.ref}>
                {isReady && rooms.width > 0 && (
                    <PieceRooms
                        choice={choice}
                        chosen={chosen}
                        covered={hasCard ? CARD_HEIGHT : 0}
                        currentId={entry?.piece.id}
                        height={height}
                        lit={litPeople}
                        onChoose={choosePeriod}
                        people={people}
                        width={rooms.width}
                    />
                )}
                <div
                    className={styles.card}
                    data-away={!hasCard || undefined}
                    inert={!hasCard}
                    style={{ height: CARD_HEIGHT }}
                >
                    {lastEntry && composerName && (
                        <PieceCard composerName={composerName} entry={lastEntry} />
                    )}
                </div>
            </div>
        </div>
    );
};
