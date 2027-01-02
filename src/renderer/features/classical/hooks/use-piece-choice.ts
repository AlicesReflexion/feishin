import { useCallback, useState } from 'react';
import { useLocation } from 'react-router';

import { Period, PieceChoice } from '/@/renderer/features/classical/utils/piece-kinds';
import { useReturnKey } from '/@/renderer/features/shared/hooks/use-saved-scroll';

export interface BoardChoice extends PieceChoice {
    period?: Period;
}

// By the visit, as going back to the page should find it as it was
const choices = new Map<string, BoardChoice>();

export const usePieceChoice = () => {
    const { key } = useLocation();
    const returnKey = useReturnKey();
    const [choice, setChoice] = useState<BoardChoice>(() => choices.get(returnKey ?? '') ?? {});
    const choose = useCallback(
        (next: BoardChoice) => {
            choices.set(key, next);
            setChoice(next);
        },
        [key],
    );
    return [choice, choose] as const;
};
