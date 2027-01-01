import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';
import { AppRoute } from '/@/renderer/router/routes';
import { typeset } from '/@/renderer/utils/typeset';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { Album, LibraryItem, QueueSong, Song } from '/@/shared/types/domain-types';

interface GoToActionProps {
    items: Album[] | QueueSong[] | Song[];
}

export const GoToAction = ({ items }: GoToActionProps) => {
    const { t } = useTranslation();
    const navigate = useNavigate();

    const { albumId, artists } = useMemo(() => {
        const firstItem = items[0];

        switch (firstItem._itemType) {
            case LibraryItem.ALBUM:
                return {
                    albumId: firstItem.id,
                    artists: firstItem.albumArtists || [],
                };
            case LibraryItem.SONG:
                return {
                    albumId: firstItem.albumId,
                    artists:
                        (firstItem.artists?.length ? firstItem.artists : firstItem.albumArtists) ||
                        [],
                };
            default:
                return {
                    albumId: null,
                    artists: [],
                };
        }
    }, [items]);

    const song = items.length === 1 && items[0]._itemType === LibraryItem.SONG ? items[0] : null;
    const { data: classical } = useQuery({
        ...classicalQueries.song(song?._serverId ?? '', song?.id ?? ''),
        enabled: !!song,
        throwOnError: false,
    });
    const pieces = classical?.pieces ?? [];

    const handleGoToAlbum = useCallback(() => {
        if (!albumId) return;
        navigate(generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId }));
    }, [albumId, navigate]);

    const handleGoToArtist = useCallback(
        (albumArtistId: string) => {
            navigate(generatePath(AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, { albumArtistId }));
        },
        [navigate],
    );

    const hasAlbum = !!albumId;

    return (
        <ContextMenu.Submenu disabled={items.length !== 1}>
            <ContextMenu.SubmenuTarget>
                <ContextMenu.Item onSelect={(e) => e.preventDefault()} rightIcon="arrowRightS">
                    {t('page.contextMenu.goTo')}
                </ContextMenu.Item>
            </ContextMenu.SubmenuTarget>
            <ContextMenu.SubmenuContent>
                {hasAlbum && (
                    <ContextMenu.Item onSelect={handleGoToAlbum}>
                        {t('page.contextMenu.goToAlbum')}
                    </ContextMenu.Item>
                )}
                {pieces.map((piece) => (
                    <ContextMenu.Item key={piece.id} onSelect={() => navigate(piecePath(piece.id))}>
                        {pieces.length > 1
                            ? `${t('page.contextMenu.goTo')} ${typeset(getPieceTitle(piece).title)}`
                            : t('page.contextMenu.goToPiece')}
                    </ContextMenu.Item>
                ))}
                {artists.map((artist) => (
                    <ContextMenu.Item key={artist.id} onSelect={() => handleGoToArtist(artist.id)}>
                        {`${t('page.contextMenu.goTo')} ${artist.name}`}
                    </ContextMenu.Item>
                ))}
            </ContextMenu.SubmenuContent>
        </ContextMenu.Submenu>
    );
};
