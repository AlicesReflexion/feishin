import { useQuery } from '@tanstack/react-query';
import uniqBy from 'lodash/uniqBy';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './piece-card.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import { OpeningBars } from '/@/renderer/features/classical/engraving/opening-bars';
import { getOpus, getYears } from '/@/renderer/features/classical/utils/piece-facts';
import { SortedPiece } from '/@/renderer/features/classical/utils/piece-kinds';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';
import { albumPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { useCurrentServerId } from '/@/renderer/store';
import { typeset } from '/@/renderer/utils/typeset';
import { LibraryItem } from '/@/shared/types/domain-types';

const MAX_SLEEVES = 4;

// What a piece is, how it begins and who plays it
export const PieceCard = memo(
    ({ composerName, entry }: { composerName: string; entry: SortedPiece }) => {
        const { t } = useTranslation();
        const serverId = useCurrentServerId() ?? '';
        const { piece } = entry;
        const { data } = useQuery(classicalQueries.piece(serverId, piece.id));
        const { data: openings } = useQuery(classicalQueries.pieceOpenings(serverId, piece.id));
        const { quoted, title } = getPieceTitle(piece);
        const facts = [composerName, getOpus(piece), getYears(piece), piece.key].filter(Boolean);
        const albums = uniqBy(
            data?.recordings.map(({ album }) => album),
            'id',
        ).slice(0, MAX_SLEEVES);

        return (
            <>
                <Link className={styles.text} to={piecePath(piece.id)}>
                    <strong>{typeset(quoted ? `${title} "${quoted}"` : title)}</strong>
                    <span className={styles.facts}>
                        <span>{typeset(facts.join(', '))}</span>
                        <small>
                            {t('page.classical.aboutMinutes', {
                                count: Math.max(1, Math.round(piece.seconds / 60)),
                            })}
                        </small>
                    </span>
                </Link>
                <div className={styles.bars}>
                    {openings?.[0] && (
                        <OpeningBars
                            key={openings[0].id}
                            maxHeight={88}
                            maxScale={0.8}
                            opening={openings[0]}
                        />
                    )}
                </div>
                <div className={styles.pile} key={piece.id}>
                    {albums.map((album) => (
                        <Link
                            aria-label={`${typeset(album.name)}, ${typeset(album.albumArtistName)}`}
                            className={styles.sleeve}
                            key={album.id}
                            state={{ item: album }}
                            title={typeset(album.name)}
                            to={albumPath(album.id)}
                        >
                            <ItemImage
                                explicitStatus={album.explicitStatus}
                                id={album.imageId}
                                itemType={LibraryItem.ALBUM}
                                poseId={album.id}
                                serverId={album._serverId}
                                src={album.imageUrl}
                                thumbHash={album.thumbHash}
                                type="itemCard"
                            />
                        </Link>
                    ))}
                </div>
            </>
        );
    },
);
