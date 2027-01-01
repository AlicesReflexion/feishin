import { generatePath } from 'react-router';

import { AppRoute } from '/@/renderer/router/routes';

export const piecePath = (pieceId: string) =>
    generatePath(AppRoute.LIBRARY_PIECES_DETAIL, { pieceId });
