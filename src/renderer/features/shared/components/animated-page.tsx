import type { ReactNode, Ref } from 'react';

import clsx from 'clsx';

import styles from './animated-page.module.css';

interface AnimatedPageProps {
    children: ReactNode;
    className?: string;
    ref?: Ref<HTMLElement>;
}

// PageStack fades pages into each other on desktop. The rest fade in here.
export const AnimatedPage = ({ children, className, ref }: AnimatedPageProps) => (
    <main className={clsx(styles.animatedPage, className)} ref={ref}>
        {children}
    </main>
);
