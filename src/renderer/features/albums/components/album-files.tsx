import { useQueries } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './album-files.module.css';

import { folderQueries } from '/@/renderer/features/folders/api/folder-api';
import { useCurrentServer } from '/@/renderer/store';
import { formatSizeString } from '/@/renderer/utils';
import { downloadAlbumFile } from '/@/renderer/utils/download-url';
import { hasFeature } from '/@/shared/api/utils';
import { getAlbumFileIcon } from '/@/shared/components/icon/file-type-icons';
import { Icon } from '/@/shared/components/icon/icon';
import { Popover } from '/@/shared/components/popover/popover';
import { AlbumFileEntry, Song } from '/@/shared/types/domain-types';
import { ServerFeature } from '/@/shared/types/features-types';

const FileList = ({ files, serverId }: { files: AlbumFileEntry[]; serverId: string }) => {
    const { t } = useTranslation();
    const groups = new Map<string, AlbumFileEntry[]>();
    for (const file of files) {
        const path = file.name.replaceAll('\\', '/');
        const directory = path.substring(0, path.lastIndexOf('/'));
        const group = groups.get(directory);
        if (group) group.push(file);
        else groups.set(directory, [file]);
    }

    return Array.from(groups, ([directory, entries]) => (
        <div key={directory}>
            {directory && (
                <div className={styles.directory}>
                    <Icon icon="folder" size={16} />
                    <span className={styles.name}>{directory}</span>
                    {entries.length}
                </div>
            )}
            {entries.map((file) => {
                const size = formatSizeString(file.size);
                return (
                    <button
                        aria-label={t('page.albumDetail.downloadFile', { name: file.name, size })}
                        className={styles.file}
                        key={file.token}
                        onClick={() => downloadAlbumFile(serverId, file.token)}
                        title={file.name}
                        type="button"
                    >
                        <Icon icon={getAlbumFileIcon(file.name)} size={18} />
                        <span className={styles.name}>
                            {file.name.slice(directory ? directory.length + 1 : 0)}
                        </span>
                        <span className={styles.size}>{size}</span>
                        <Icon icon="download" size={16} />
                    </button>
                );
            })}
        </div>
    ));
};

export const AlbumFiles = ({ serverId, songs }: { serverId: string; songs: Song[] }) => {
    const { t } = useTranslation();
    const server = useCurrentServer();
    const [opened, setOpened] = useState(false);
    const supported = server?.id === serverId && hasFeature(server, ServerFeature.ALBUM_FILES);
    // The extension takes a directory ID. Different discs may live in different directories.
    const folders = useMemo(() => {
        const paths = new Map<string, string>();
        if (supported) {
            for (const { folderId, path } of songs) {
                if (folderId && folderId !== '0' && !paths.has(folderId)) {
                    paths.set(folderId, path?.split(/[\\/]/).at(-2) || folderId);
                }
            }
        }
        return Array.from(paths, ([id, name]) => ({
            id,
            name,
            query: folderQueries.albumFiles({ query: { id }, serverId }),
        }));
    }, [serverId, songs, supported]);

    const results = useQueries({ queries: folders.map((folder) => folder.query) });
    const count = results.reduce((total, result) => total + (result.data?.length ?? 0), 0);
    const failed = results.filter((result) => result.isError);
    if (!count && !failed.length) return null;

    const title = t('page.albumDetail.files');
    return (
        <span className={styles.meta}>
            <span aria-hidden="true">·</span>
            <Popover
                middlewares={{ size: true }}
                onChange={setOpened}
                opened={opened}
                position="bottom-end"
                returnFocus
                trapFocus
                width="min(490px, calc(100vw - 24px))"
            >
                <Popover.Target>
                    <button
                        className={styles.trigger}
                        onClick={() => setOpened(!opened)}
                        type="button"
                    >
                        <Icon icon="paperclip" size={16} />
                        {count ? t('entity.fileWithCount', { count }) : title}
                    </button>
                </Popover.Target>
                <Popover.Dropdown aria-label={title} className={styles.dropdown} p={0}>
                    <div className={styles.header}>
                        <strong>{title}</strong>
                        {count || null}
                        <button
                            aria-label={t('common.close')}
                            className={styles.close}
                            onClick={() => setOpened(false)}
                            type="button"
                        >
                            <Icon icon="x" size={18} />
                        </button>
                    </div>
                    <div className={styles.list}>
                        {opened &&
                            results.map(({ data }, index) =>
                                data?.length ? (
                                    <div key={folders[index].id}>
                                        {folders.length > 1 && (
                                            <div className={styles.directory}>
                                                {folders[index].name}
                                            </div>
                                        )}
                                        <FileList files={data} serverId={serverId} />
                                    </div>
                                ) : null,
                            )}
                        {!!failed.length && (
                            <button
                                className={styles.file}
                                onClick={() => failed.forEach((result) => result.refetch())}
                                type="button"
                            >
                                {t('error.genericError')} · {t('common.retry')}
                            </button>
                        )}
                    </div>
                </Popover.Dropdown>
            </Popover>
        </span>
    );
};
