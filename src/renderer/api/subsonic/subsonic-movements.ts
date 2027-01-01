import type { PieceMovement } from '/@/shared/types/classical-types';

export interface RawMovements {
    id: string[];
    key: (null | string)[];
    numeral: (null | string)[];
    parentId: (null | string)[];
    position: (null | number)[];
    title: string[];
}

// Each part is before what is in it
export const toMovements = (rows: RawMovements): PieceMovement[] => {
    const depths = new Map<null | string, number>();
    const toKey = (i: number) => [rows.parentId[i], rows.numeral[i], rows.title[i]].join();
    const seen = new Set(rows.id.flatMap((_, i) => (rows.position[i] === null ? [] : toKey(i))));
    return rows.id.flatMap((id, i) => {
        const depth = (depths.get(rows.parentId[i]) ?? -1) + 1;
        depths.set(id, depth);
        const { [i]: numeral } = rows.numeral;
        const { [i]: title } = rows.title;
        // Without a position, it can be one that is there as well
        if (rows.position[i] === null && seen.has(toKey(i))) return [];
        seen.add(toKey(i));
        return [{ depth, id, key: rows.key[i], numeral, title }];
    });
};
