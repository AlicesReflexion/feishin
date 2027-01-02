import type { Composer } from '/@/shared/types/classical-types';

import groupBy from 'lodash/groupBy';

const splitName = ({ name, sortName }: Composer) => {
    // Without one, several composers can be in the name
    const [last, first] = sortName?.split(',').map((part) => part.trim()) ?? [name];
    return { first, last };
};

// "Dvořák". Of several with the same one, the first keeps it, and the others are "Clara Schumann" or
// "C. P. E. Bach".
export const getShortNames = (composers: Composer[]) => {
    const names = new Map<string, string>();
    for (const [last, same] of Object.entries(groupBy(composers, (one) => splitName(one).last))) {
        same.forEach((composer, i) => {
            const { first } = splitName(composer);
            const given = first?.split(/[\s-]+/).filter((name) => /^\p{Lu}/u.test(name)) ?? [];
            const short = given.length > 1 ? given.map((name) => `${name[0]}.`).join(' ') : first;
            names.set(composer.id, i && short ? `${short} ${last}` : last);
        });
    }
    return names;
};
