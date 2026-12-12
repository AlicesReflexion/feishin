import styles from './left-sidebar.module.css';

import { Sidebar } from '/@/renderer/features/sidebar/components/sidebar';

export const LeftSidebar = () => {
    return (
        <aside className={styles.container} id="sidebar">
            <Sidebar />
        </aside>
    );
};
