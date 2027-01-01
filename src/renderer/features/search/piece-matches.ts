import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';
import { simplify } from '/@/renderer/features/search/genre-matches';
import { Piece } from '/@/shared/types/classical-types';

export const PIECE_LIMIT = 5;

// Like `nameRank`. What isn't in the library comes after everything that is, as there are more pieces
// called "Spring" than anyone has albums of.
export const pieceRank = (piece: Piece, term: string) => {
    if (!piece.recordingCount) return 3;
    const { quoted, title } = getPieceTitle(piece);
    const wanted = simplify(term);
    const names = [title, quoted ?? '', piece.name].map(simplify);
    if (names.some((name) => name.startsWith(wanted))) return 0;
    return names.some((name) => name.includes(wanted)) ? 1 : 2;
};
