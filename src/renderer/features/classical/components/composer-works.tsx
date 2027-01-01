import partition from 'lodash/partition';
import { memo, RefObject, SyntheticEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './composer-works.module.css';

import { PieceIndex } from '/@/renderer/features/classical/components/piece-index';
import { PiecePreview } from '/@/renderer/features/classical/components/piece-preview';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { getWorkRows, WorkRow } from '/@/renderer/features/classical/utils/work-rows';
import { typeset } from '/@/renderer/utils/typeset';
import { whenStill } from '/@/renderer/utils/when-still';
import { ComposerWorks as Works } from '/@/shared/types/classical-types';

// So much of the top of the page is under the preview
const PREVIEW_HEIGHT = 230;
// Before a pointer that only passes by is taken for interest. It is also how long the preview stays
// while the pointer is between two pieces.
const HOVER_MS = 80;

// There can be a thousand pieces, and none of them changes with the one under the pointer
const Row = memo(({ isOnly, row }: { isOnly: boolean; row: WorkRow }) => {
    const { t } = useTranslation();
    const { collection, name, ownedCount, pieces } = row;
    const title = name
        ? typeset(name)
        : t(isOnly ? 'page.classical.works' : 'page.classical.onTheirOwn');
    const isComplete = ownedCount === pieces.length;

    return (
        <section className={styles.row}>
            <h3 className={styles.name}>
                {collection ? <Link to={piecePath(collection.id)}>{title}</Link> : title}
                <small>
                    {isComplete
                        ? t('page.classical.allOf', { count: ownedCount })
                        : t('page.classical.someOf', { count: ownedCount, total: pieces.length })}
                </small>
            </h3>
            <PieceIndex
                hasPreview
                isCollection={!!collection}
                isMixed={name === null}
                pieces={pieces}
            />
        </section>
    );
});

Row.displayName = 'Row';

interface ComposerWorksProps {
    // At the top of the page, for what the piece under the pointer is
    previewRef: RefObject<HTMLElement | null>;
    works: Works;
}

interface Shown {
    id: string;
    // How far down, if the preview would be over the piece at the top
    low: null | number;
    node: HTMLElement;
}

// Everything a composer wrote: printed if the library has it, or else pencilled in
export const ComposerWorks = ({ previewRef, works }: ComposerWorksProps) => {
    const { t } = useTranslation();
    const [owned, missing] = useMemo(
        () => partition(getWorkRows(works.pieces), ({ ownedCount }) => ownedCount > 0),
        [works.pieces],
    );
    const [openKeys, setOpenKeys] = useState<string[]>([]);
    const [shown, setShown] = useState<null | Shown>(null);

    const piece = works.pieces.find(({ id }) => id === shown?.id);

    const cancel = useRef<() => void>(undefined);
    useEffect(() => () => cancel.current?.(), []);
    const change = (next: () => null | Shown) => {
        cancel.current?.();
        cancel.current = whenStill(HOVER_MS, () => setShown(next()));
    };
    const show = ({ target }: SyntheticEvent) => {
        const link = (target as Element).closest<HTMLElement>('[data-piece]');
        change(() => {
            const node = previewRef.current;
            if (!link || !node) return null;
            const view = link.closest('[data-overlayscrollbars-viewport]')?.getBoundingClientRect();
            const isLow = view && link.getBoundingClientRect().top - view.top < PREVIEW_HEIGHT;
            return { id: link.dataset.piece!, low: isLow ? view.height : null, node };
        });
    };
    const hide = () => change(() => null);

    return (
        <>
            {shown &&
                piece &&
                createPortal(
                    <PiecePreview low={shown.low} piece={piece} works={works} />,
                    shown.node,
                )}
            <div
                className={styles.works}
                onBlur={hide}
                onFocus={show}
                onPointerLeave={hide}
                onPointerOver={show}
            >
                {owned.map((row) => (
                    <Row isOnly={owned.length === 1 && !missing.length} key={row.key} row={row} />
                ))}
                {missing.length > 0 && (
                    <section className={styles.row}>
                        <h3 className={styles.name} data-missing>
                            {t('page.classical.notHere')}
                        </h3>
                        <ul className={styles.kinds}>
                            {missing.map(({ key, name, pieces }) => (
                                <li key={key}>
                                    <button
                                        aria-expanded={openKeys.includes(key)}
                                        onClick={() =>
                                            setOpenKeys((keys) =>
                                                keys.includes(key)
                                                    ? keys.filter((other) => other !== key)
                                                    : [...keys, key],
                                            )
                                        }
                                        type="button"
                                    >
                                        {name ? typeset(name) : t('page.classical.onTheirOwn')}
                                        <small>{pieces.length}</small>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                {missing
                    .filter(({ key }) => openKeys.includes(key))
                    .map((row) => (
                        <Row isOnly={false} key={row.key} row={row} />
                    ))}
            </div>
        </>
    );
};
