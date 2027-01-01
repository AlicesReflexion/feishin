import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import styles from './piece-detail-route.module.css';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import gatefold from '/@/renderer/features/albums/routes/album-detail-route.module.css';
import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import { PieceAbout } from '/@/renderer/features/classical/components/piece-about';
import { PieceMovements } from '/@/renderer/features/classical/components/piece-movements';
import { PieceRelated } from '/@/renderer/features/classical/components/piece-related';
import { PieceSheet } from '/@/renderer/features/classical/components/piece-sheet';
import { PieceVersions } from '/@/renderer/features/classical/components/piece-versions';
import { getOpus, getYears } from '/@/renderer/features/classical/utils/piece-facts';
import { getUsualMinutes, toVersions } from '/@/renderer/features/classical/utils/piece-recordings';
import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { DetailBackButton } from '/@/renderer/features/shared/components/walnut/detail-back-button';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { WalnutExternalLinks } from '/@/renderer/features/shared/components/walnut/walnut-external-links';
import { useSavedScroll } from '/@/renderer/features/shared/hooks/use-saved-scroll';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId, usePlayerSong, usePlayerStatus } from '/@/renderer/store';
import { typeset } from '/@/renderer/utils/typeset';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Composer, PieceDescription, PieceDetail } from '/@/shared/types/classical-types';
import { PlayerStatus } from '/@/shared/types/types';

// "Prokofiev" for a search, also if the name is Cyrillic
const getSurname = ({ name, sortName }: Composer) => (sortName ?? name).split(',')[0];

const Description = ({ description }: { description: PieceDescription }) => {
    const { t } = useTranslation();
    const { license, text, title, url } = description;
    if (!text) return null;
    const credit = [title && typeset(title), t('page.classical.wikipedia'), license]
        .filter(Boolean)
        .join(', ');

    return (
        <div className={styles.description}>
            {text.split(/\n+/).map((paragraph, i) => (
                <p key={i}>{typeset(paragraph)}</p>
            ))}
            <small>
                {url ? (
                    <a href={url} rel="noopener noreferrer" target="_blank">
                        {credit}
                    </a>
                ) : (
                    credit
                )}
            </small>
        </div>
    );
};

const PiecePage = ({ detail, serverId }: { detail: PieceDetail; serverId: string }) => {
    const { t } = useTranslation();
    const notesRef = useSavedScroll('notes');
    const versionsRef = useSavedScroll('versions');
    const currentSong = usePlayerSong();
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING;
    const { composer, piece } = detail;

    const openingsQuery = useQuery(classicalQueries.pieceOpenings(serverId, piece.id));
    const { data: movements } = useQuery(classicalQueries.pieceMovements(serverId, piece.id));
    const { data: description } = useQuery(classicalQueries.pieceDescription(serverId, piece.id));
    const openings = openingsQuery.data;
    const [chosenId, setChosenId] = useState<string>();
    const sheetRef = useRef<HTMLElement>(null);
    const opening = openings?.find(({ id }) => id === chosenId) ?? openings?.[0];
    // The bars of the piece are mostly those of its first movement
    const shownId = opening?.id === piece.id ? undefined : opening?.id;
    const withOpening = useMemo(() => new Set(openings?.map(({ id }) => id)), [openings]);

    const versions = useMemo(
        () => toVersions(detail.recordings, piece.id, composer),
        [composer, detail.recordings, piece.id],
    );
    const isCurrent = versions.some(({ songs }) =>
        songs.some(({ _serverId, id }) => id === currentSong?.id && _serverId === serverId),
    );
    const minutes = getUsualMinutes(versions, movements);
    const { quoted, title } = getPieceTitle(piece);
    const facts = [
        getYears(piece),
        piece.key,
        minutes && t('page.classical.aboutMinutes', { count: minutes }),
    ].filter(Boolean);
    const opus = [getOpus(piece), piece.opus && piece.catalogue].filter(Boolean).join(', ');
    const search = [composer && getSurname(composer), title, getOpus(piece)]
        .filter(Boolean)
        .join(' ');

    return (
        <div className={gatefold.layout}>
            <div className={gatefold.back}>
                <DetailBackButton fallback={AppRoute.LIBRARY_ALBUM_ARTISTS} title={title} />
            </div>
            <NativeScrollArea noHeader style={{ flex: 1, height: 'auto', minHeight: 0 }}>
                <div className={clsx(gatefold.spread, styles.spread)}>
                    <section className={clsx(gatefold.notes, styles.notes)} ref={notesRef}>
                        <div className={styles.piece}>
                            <div className={styles.front}>
                                {(openingsQuery.isPending || opening) && (
                                    <PieceSheet
                                        isPlaying={isCurrent && isPlaying}
                                        opening={opening}
                                        ref={sheetRef}
                                    />
                                )}
                                {facts.length > 0 && (
                                    <div className={styles.facts}>
                                        {facts.map((fact) => (
                                            <span key={fact}>{fact}</span>
                                        ))}
                                    </div>
                                )}
                                <h1
                                    className={styles.title}
                                    data-long={title.length > 30 || undefined}
                                >
                                    {typeset(title)}
                                    {quoted && (
                                        <span className={styles.quoted}>
                                            {typeset(`"${quoted}"`)}
                                        </span>
                                    )}
                                </h1>
                                <div className={styles.composer}>
                                    {composer?.artist ? (
                                        <Link to={artistPath(composer.artist.id)}>
                                            {typeset(composer.name)}
                                        </Link>
                                    ) : (
                                        composer && typeset(composer.name)
                                    )}
                                    {opus && <span className={styles.opus}>{opus}</span>}
                                </div>
                                <PieceAbout detail={detail} />
                            </div>
                            <div className={styles.more}>
                                {movements && movements.length > 0 && (
                                    <PieceMovements
                                        movements={movements}
                                        onShow={(id) => {
                                            setChosenId(id);
                                            // The movements of an opera are far below it
                                            sheetRef.current?.scrollIntoView({ block: 'nearest' });
                                        }}
                                        shownId={shownId}
                                        withOpening={withOpening}
                                    />
                                )}
                                {description && <Description description={description} />}
                                {versions.length > 0 && (
                                    <div className={styles.links}>
                                        <WalnutExternalLinks kind="piece" search={search} />
                                    </div>
                                )}
                            </div>
                        </div>
                    </section>
                    <svg
                        aria-hidden
                        className={gatefold.fold}
                        preserveAspectRatio="none"
                        viewBox="0 0 5 100"
                    >
                        <path d="M2.6 0Q1.9 26 2.8 52T2.3 100" />
                    </svg>
                    <section className={clsx(gatefold.tracks, styles.tracks)} ref={versionsRef}>
                        <div className={styles.versions}>
                            {versions.length > 0 ? (
                                <PieceVersions versions={versions} />
                            ) : (
                                <div className={styles.missing}>
                                    <p className={styles.notHere}>{t('page.classical.notHere')}</p>
                                    <p>{t('page.classical.lookElsewhere')}</p>
                                    <WalnutExternalLinks kind="piece" search={search} />
                                </div>
                            )}
                            <PieceRelated detail={detail} serverId={serverId} />
                        </div>
                    </section>
                </div>
            </NativeScrollArea>
        </div>
    );
};

const PieceDetailRoute = () => {
    const { t } = useTranslation();
    const { pieceId } = useParams() as { pieceId: string };
    const serverId = useCurrentServerId();
    const { data: detail, error, isPending } = useQuery(classicalQueries.piece(serverId, pieceId));

    if (error) throw error;
    return (
        <AnimatedPage key={pieceId}>
            {detail ? (
                <PiecePage detail={detail} serverId={serverId} />
            ) : isPending ? (
                <Spinner container />
            ) : (
                <div className={styles.unknown}>
                    <DetailBackButton fallback={AppRoute.LIBRARY_ALBUM_ARTISTS} title="" />
                    <p>{t('page.classical.unknownPiece')}</p>
                </div>
            )}
        </AnimatedPage>
    );
};

const PieceDetailRouteWithBoundary = () => (
    <PageErrorBoundary>
        <PieceDetailRoute />
    </PageErrorBoundary>
);

export default PieceDetailRouteWithBoundary;
