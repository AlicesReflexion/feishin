import type { Genre } from '/@/shared/types/domain-types';

import { ComponentProps, useContext } from 'react';
import { generatePath, Link, useNavigate } from 'react-router';

import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { prefetchGenre } from '/@/renderer/features/genres/api/genres-api';
import { PageContext } from '/@/renderer/router/page-context';
import { getPreviousPath } from '/@/renderer/router/page-history';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { LibraryItem } from '/@/shared/types/domain-types';

interface GenreLinkProps extends Omit<ComponentProps<typeof Link>, 'state' | 'to'> {
    // For the context menu
    genre?: Genre;
    // The way to the genre, which its page shows. All genres if it is empty.
    path: string[];
}

export const GenreLink = ({ genre, path, ...props }: GenreLinkProps) => {
    const navigate = useNavigate();
    const serverId = useCurrentServerId();
    const { idx } = useContext(PageContext);
    const genreId = path.at(-1);
    const to = genreId
        ? generatePath(AppRoute.LIBRARY_GENRES_DETAIL, { genreId })
        : AppRoute.LIBRARY_GENRES;

    return (
        <Link
            {...props}
            draggable={false}
            onClick={(event) => {
                const { altKey, ctrlKey, metaKey, shiftKey } = event;
                if (altKey || ctrlKey || metaKey || shiftKey) return;
                // The page is still there, and scrolled to where it was
                if (idx === undefined || getPreviousPath(idx) !== to) return;
                event.preventDefault();
                navigate(-1);
            }}
            onContextMenu={(event) => {
                if (!genre) return;
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: [genre], type: LibraryItem.GENRE },
                    event,
                });
            }}
            // So that the covers know where to go by the time of the click
            onPointerDown={() => {
                if (genreId && serverId) void prefetchGenre(serverId, genreId);
            }}
            state={{ path }}
            to={to}
        />
    );
};
