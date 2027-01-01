import { useTranslation } from 'react-i18next';

import { CastLabel } from '/@/renderer/features/classical/utils/programme';

const ROLES = new Set<string>([
    'choir',
    'chorusmaster',
    'concertmaster',
    'conductor',
    'ensemble',
    'orchestra',
    'performer',
    'voice',
] satisfies CastLabel[]);

// "piano, celesta" or "conductor". What they play is in the language of the server.
export const useCastLabels = () => {
    const { t } = useTranslation();
    return (labels: string[]) =>
        labels
            .map((label) =>
                ROLES.has(label) ? t(`page.classical.role.${label as CastLabel}`) : label,
            )
            .join(', ');
};
