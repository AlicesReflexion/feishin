import clsx from 'clsx';
import { CSSProperties, Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './album-programme.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { AlbumTrackRow } from '/@/renderer/features/albums/components/album-track-row';
import { DiscTitle } from '/@/renderer/features/albums/components/disc-title';
import { useTrackRows } from '/@/renderer/features/albums/hooks/use-track-rows';
import { Brace } from '/@/renderer/features/classical/components/brace';
import { CastName } from '/@/renderer/features/classical/components/programme-cast';
import { useCastLabels } from '/@/renderer/features/classical/hooks/use-cast-labels';
import { usePieceDetails } from '/@/renderer/features/classical/hooks/use-piece-details';
import { getYears } from '/@/renderer/features/classical/utils/piece-facts';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';
import {
    CastMember,
    Programme,
    ProgrammeBlock,
    ProgrammeRow,
} from '/@/renderer/features/classical/utils/programme';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { typeset } from '/@/renderer/utils/typeset';
import { Icon } from '/@/shared/components/icon/icon';
import { Composer, Piece } from '/@/shared/types/classical-types';
import { Album, LibraryItem, Song } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

// Long ones need more room, and the titles should still be in line
const getNumeralWidth = (rows: ProgrammeBlock['rows']) => {
    const length = Math.max(...rows.map(({ numeral }) => numeral?.length ?? 0));
    return {
        '--numeral-width': `${Math.max(40, 12 + 10.5 * Math.min(length, 8))}px`,
    } as CSSProperties;
};

// "Philharmonia Orchestra, orchestra" tells nothing new
const hasLabel = ({ labels, role }: CastMember) =>
    labels[0] !== role || !['choir', 'ensemble', 'orchestra'].includes(role);

// An opera has dozens of them
const MAX_CAST = 4;

const ComposerLine = ({ composer: { artist, name } }: { composer: Composer }) => {
    if (!artist) return <div className={styles.composer}>{typeset(name)}</div>;
    return (
        <Link className={styles.composer} to={artistPath(artist.id)}>
            <span className={styles.portrait}>
                <ItemImage
                    id={artist.imageId}
                    itemType={LibraryItem.ALBUM_ARTIST}
                    serverId={artist._serverId}
                    src={artist.imageUrl}
                    type="table"
                />
            </span>
            {typeset(name)}
        </Link>
    );
};

const BlockCast = ({ cast }: { cast: CastMember[] }) => {
    const { t } = useTranslation();
    const getLabel = useCastLabels();
    const [isOpen, setIsOpen] = useState(false);
    const shown = isOpen || cast.length <= MAX_CAST + 1 ? cast : cast.slice(0, MAX_CAST);

    return (
        <p className={styles.cast}>
            {shown.map((member) => (
                <span className={styles.member} key={member.artistId ?? member.name}>
                    <CastName member={member} />
                    {hasLabel(member) && <small> {getLabel(member.labels)}</small>}
                </span>
            ))}
            {shown.length < cast.length && (
                <button className={styles.more} onClick={() => setIsOpen(true)} type="button">
                    {t('page.classical.andMore', { count: cast.length - shown.length })}
                </button>
            )}
        </p>
    );
};

interface AlbumProgrammeProps {
    album: Album;
    programme: Programme;
    songs: Song[];
}

// The songs of an album as a concert programme: pieces, and their movements under one bracket
export const AlbumProgramme = ({ album, programme, songs }: AlbumProgrammeProps) => {
    const { t } = useTranslation();
    const { addToQueueByData } = usePlayer();
    const getDetails = usePieceDetails();
    const getLabel = useCastLabels();
    const getRow = useTrackRows(songs);
    const { blocks, isOwnMusic } = programme;

    const getLinkTitle = ({ recordingCount: count }: Piece) =>
        count > 1
            ? t('page.classical.versionWithCount', { count })
            : t('page.classical.aboutPiece');

    const renderRow = ({ cast, piece, type }: ProgrammeBlock, row: ProgrammeRow) => {
        const { numeral, piece: own, song, title } = row;
        if (type === 'songs') {
            return (
                <AlbumTrackRow
                    albumArtistName={album.albumArtistName}
                    albumArtists={album.albumArtists}
                    {...getRow(song)}
                />
            );
        }
        const isSingle = type === 'piece';
        const names = isSingle
            ? cast.map((member) =>
                  hasLabel(member) ? `${member.name} (${getLabel(member.labels)})` : member.name,
              )
            : [];
        return (
            <AlbumTrackRow
                detail={own ? getDetails(own, isSingle ? null : piece) : undefined}
                linkTitle={own ? getLinkTitle(own) : undefined}
                linkTo={own ? piecePath(own.id) : undefined}
                note={names.join(', ')}
                numeral={isSingle ? undefined : numeral}
                title={title}
                year={isSingle && own && !isOwnMusic ? getYears(own) : null}
                {...getRow(song)}
            />
        );
    };

    const renderRows = (block: ProgrammeBlock) =>
        block.rows.map((row, i) => (
            <Fragment key={row.song.id}>
                {/* That of the first one is above the composer */}
                {row.isNewDisc && i > 0 && <DiscTitle song={row.song} />}
                {row.heading && <h3 className={styles.heading}>{typeset(row.heading)}</h3>}
                {renderRow(block, row)}
            </Fragment>
        ));

    return blocks.map((block, index) => {
        const { cast, composer, key, piece, rows, type } = block;
        const [{ isNewDisc, song: firstSong }] = rows;
        const shownComposer = isOwnMusic ? null : composer;
        const isGroup = type === 'movements' || type === 'collection';
        const before = blocks[index - 1];
        const isApart = isGroup || shownComposer || (before && before.type !== type) || isNewDisc;
        const title = isGroup && piece ? getPieceTitle(piece) : null;
        const details = isGroup && piece ? getDetails(piece) : '';

        return (
            <section className={clsx({ [styles.apart]: isApart })} key={key}>
                {isNewDisc && <DiscTitle song={firstSong} />}
                {shownComposer && <ComposerLine composer={shownComposer} />}
                {piece && title && (
                    <>
                        <div className={styles.head}>
                            <div className={styles.words}>
                                <h2 className={styles.title}>
                                    <button
                                        aria-label={t('page.classical.playPiece', {
                                            piece: title.title,
                                        })}
                                        onClick={() =>
                                            addToQueueByData(
                                                rows.map(({ song }) => song),
                                                Play.NOW,
                                            )
                                        }
                                        type="button"
                                    >
                                        {typeset(title.title)}
                                    </button>
                                </h2>
                                {title.quoted && (
                                    <span className={styles.quoted}>
                                        {typeset(`"${title.quoted}"`)}
                                    </span>
                                )}
                                {details && <span className={styles.details}>{details}</span>}
                                <Link className={styles.about} to={piecePath(piece.id)}>
                                    {getLinkTitle(piece)}
                                    <Icon icon="arrowRightS" size={16} />
                                </Link>
                            </div>
                            {!isOwnMusic && <span className={styles.year}>{getYears(piece)}</span>}
                        </div>
                        {cast.length > 0 && <BlockCast cast={cast} />}
                    </>
                )}
                {isGroup ? (
                    <div className={styles.group}>
                        <Brace seed={index} />
                        <div className={styles.rows} style={getNumeralWidth(rows)}>
                            {renderRows(block)}
                        </div>
                    </div>
                ) : (
                    renderRows(block)
                )}
            </section>
        );
    });
};
