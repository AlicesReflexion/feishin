import uniqBy from 'lodash/uniqBy';
import { useTranslation } from 'react-i18next';

import styles from './piece-preview.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { getOpus, getYears } from '/@/renderer/features/classical/utils/piece-facts';
import { getAlbumArtist } from '/@/renderer/features/classical/utils/piece-recordings';
import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';
import { typeset } from '/@/renderer/utils/typeset';
import { ComposerWorks, Piece } from '/@/shared/types/classical-types';
import { LibraryItem } from '/@/shared/types/domain-types';

const MAX_SLEEVES = 4;

interface PiecePreviewProps {
    // Where the bottom of the page is, if it should be there
    low: null | number;
    piece: Piece;
    works: ComposerWorks;
}

// What the piece under the pointer is, and who plays it
export const PiecePreview = ({ low, piece, works }: PiecePreviewProps) => {
    const { t } = useTranslation();
    const { quoted, title } = getPieceTitle(piece);
    const facts = [piece.key, getOpus(piece), getYears(piece)].filter(Boolean).join(', ');
    const versions = (works.recordings[piece.id] ?? []).flatMap(({ albumId, performers }) => {
        const album = works.albums.find(({ id }) => id === albumId);
        if (!album) return [];
        return { album, name: performers[0] ?? getAlbumArtist(album, works.composer.artist?.id) };
    });
    // An archive can have several takes
    const albums = uniqBy(
        versions.map(({ album }) => album),
        'id',
    );
    const names = [...new Set(versions.map(({ name }) => name))];

    return (
        <div
            aria-hidden
            className={styles.preview}
            style={low === null ? undefined : { top: low - 20, translate: '0 -100%' }}
        >
            <div className={styles.text}>
                <p>{typeset(quoted ? `${title} "${quoted}"` : title)}</p>
                {facts && <small>{facts}</small>}
                <small className={styles.who}>
                    {names.length ? typeset(names.join(', ')) : t('page.classical.notHere')}
                </small>
            </div>
            {albums.length > 0 && (
                <div className={styles.pile}>
                    {albums.slice(0, MAX_SLEEVES).map((album) => (
                        <span className={styles.sleeve} key={album.id}>
                            <ItemImage
                                enableDebounce={false}
                                enableViewport={false}
                                explicitStatus={album.explicitStatus}
                                id={album.imageId}
                                itemType={LibraryItem.ALBUM}
                                poseId={album.id}
                                serverId={album._serverId}
                                src={album.imageUrl}
                                thumbHash={album.thumbHash}
                                type="itemCard"
                            />
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
};
