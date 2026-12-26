import {
    HoverCard as MantineHoverCard,
    HoverCardProps as MantineHoverCardProps,
} from '@mantine/core';
import clsx from 'clsx';

import styles from './hover-card.module.css';

import sheet from '/@/shared/components/menu-sheet/menu-sheet.module.css';

interface HoverCardProps extends MantineHoverCardProps {}

export const HoverCard = ({ children, classNames, ...props }: HoverCardProps) => {
    return (
        <MantineHoverCard
            classNames={{
                dropdown: clsx(sheet.sheet, styles.dropdown),
                ...classNames,
            }}
            {...props}
        >
            {children}
        </MantineHoverCard>
    );
};

HoverCard.Target = MantineHoverCard.Target;
HoverCard.Dropdown = MantineHoverCard.Dropdown;
