import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './room-pieces.module.css';

import { LinkTarget } from '/@/renderer/features/classical/utils/person-link';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { PieceText } from '/@/renderer/features/classical/utils/room-pieces';

// A little more than they take to fade
const LEAVE_MS = 200;

const Texts = memo(
    ({
        currentId,
        getLink,
        isLeaving,
        lit,
        texts,
    }: Omit<RoomPiecesProps, 'choiceKey'> & { isLeaving?: boolean }) => {
        const { t } = useTranslation();

        return (
            <div
                aria-hidden={isLeaving}
                className={styles.pieces}
                data-leaving={isLeaving || undefined}
                inert={isLeaving}
            >
                {texts.map((text) => {
                    const { composerId, fontSize, height, hiddenCount, key, kind, pieceId } = text;
                    const common = {
                        className: styles.text,
                        'data-kind': kind,
                        'data-lit': lit?.has(composerId) || undefined,
                        style: {
                            fontSize,
                            height,
                            transform: `translate(${text.x}px, ${text.y}px)`,
                            width: text.width,
                        },
                    };
                    if (pieceId) {
                        return (
                            <Link
                                {...common}
                                aria-current={pieceId === currentId || undefined}
                                data-hover={`piece:${pieceId}`}
                                key={key}
                                to={piecePath(pieceId)}
                            >
                                {text.text}
                            </Link>
                        );
                    }
                    if (hiddenCount) {
                        return (
                            <Link {...common} key={key} {...getLink(composerId)}>
                                {t('page.classical.andMore', { count: hiddenCount })}
                            </Link>
                        );
                    }
                    return (
                        <span {...common} key={key}>
                            {text.text}
                        </span>
                    );
                })}
            </div>
        );
    },
);

interface RoomPiecesProps {
    // What was chosen, as a change of that is what moves them
    choiceKey: string;
    currentId?: string;
    // To the page of a composer
    getLink: (composerId: string) => LinkTarget;
    lit?: Set<string>;
    texts: PieceText[];
}

// The pieces that were chosen, below their composers. Those from before are gone before the next ones
// are there.
export const RoomPieces = ({ choiceKey, texts, ...rest }: RoomPiecesProps) => {
    const [shown, setShown] = useState({ id: choiceKey, texts });
    const [leaving, setLeaving] = useState<typeof shown>();
    if (shown.texts !== texts) {
        if (shown.id !== choiceKey) setLeaving(shown);
        setShown({ id: choiceKey, texts });
    }
    useEffect(() => {
        if (!leaving) return undefined;
        const timer = setTimeout(() => setLeaving(undefined), LEAVE_MS);
        return () => clearTimeout(timer);
    }, [leaving]);

    return [leaving, shown].map(
        (one) =>
            one &&
            one.texts.length > 0 && (
                <Texts {...rest} isLeaving={one === leaving} key={one.id} texts={one.texts} />
            ),
    );
};
