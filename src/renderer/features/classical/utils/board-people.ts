import type { Period, SortedPiece } from '/@/renderer/features/classical/utils/piece-kinds';
import type { Composer, Piece } from '/@/shared/types/classical-types';

import groupBy from 'lodash/groupBy';
import maxBy from 'lodash/maxBy';
import orderBy from 'lodash/orderBy';
import sortBy from 'lodash/sortBy';

import { getShortNames } from '/@/renderer/features/classical/utils/composer-names';
import { getBirthYear } from '/@/renderer/features/classical/utils/piece-kinds';
import { typeset } from '/@/renderer/utils/typeset';

export interface Person {
    composer: Composer;
    name: string;
    period: Period;
    // The one with the most recordings
    topPiece: Piece;
}

// Everybody who wrote something that the library has, in the order they were born
export const getPeople = (entries: SortedPiece[]): Person[] => {
    const all = Object.values(groupBy(entries, ({ composer }) => composer.id));
    const names = getShortNames(orderBy(all, 'length', 'desc').map(([{ composer }]) => composer));
    return sortBy(
        all,
        ([{ composer }]) => getBirthYear(composer) ?? composer.firstYear ?? Infinity,
    ).map((own) => {
        const [{ composer, period }] = own;
        const { piece } = maxBy(own, ({ piece }) => piece.recordingCount)!;
        return { composer, name: typeset(names.get(composer.id)!), period, topPiece: piece };
    });
};
