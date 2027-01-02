import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useLocation } from 'react-router';

import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import {
    isChosen,
    PieceChoice,
    sortPieces,
} from '/@/renderer/features/classical/utils/piece-kinds';
import { useCurrentServerId } from '/@/renderer/store';

// The pieces that the link to the page of their composer was about, like all nocturnes
export const useMarkedPieces = (composerId?: string): Set<string> | undefined => {
    const serverId = useCurrentServerId() ?? '';
    const choice = useLocation().state?.pieces as PieceChoice | undefined;
    const { data } = useQuery({
        ...classicalQueries.owned(serverId),
        enabled: !!choice && !!composerId,
    });
    return useMemo(() => {
        const composers = data?.composers.filter(({ id }) => id === composerId);
        if (!choice || !data || !composers?.length) return undefined;
        const marked = sortPieces({ composers, pieces: data.pieces }).filter((entry) =>
            isChosen(entry, choice),
        );
        return new Set(marked.map(({ piece }) => piece.id));
    }, [choice, composerId, data]);
};
