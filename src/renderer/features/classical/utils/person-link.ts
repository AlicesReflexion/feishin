import type { Person } from '/@/renderer/features/classical/utils/board-people';
import type { PieceChoice } from '/@/renderer/features/classical/utils/piece-kinds';
import type { LinkProps } from 'react-router';

import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';

export type LinkTarget = Pick<LinkProps, 'state' | 'to'>;

// To the page of a composer, with what was chosen highlighted
export const getPersonLink = (
    { composer: { artist }, topPiece }: Person,
    { form, key, players }: PieceChoice,
): LinkTarget => {
    // Without a page of their own, as they are only in the name of several
    if (!artist) return { to: piecePath(topPiece.id) };
    const pieces = form || key || players ? { form, key, players } : undefined;
    return { state: { item: artist, pieces }, to: artistPath(artist.id) };
};
