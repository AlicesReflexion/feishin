import { useQueries, UseQueryResult } from '@tanstack/react-query';
import { memo, RefObject, useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import styles from './album-files.module.css';

import { useItemImageUrl } from '/@/renderer/components/item-image/item-image';
import {
    getPreviewKind,
    PreviewFile,
} from '/@/renderer/features/albums/components/album-file-content';
import { AlbumFilePreview } from '/@/renderer/features/albums/components/album-file-preview';
import { folderQueries } from '/@/renderer/features/folders/api/folder-api';
import { useCoverColor } from '/@/renderer/hooks/use-cover-color';
import { useCurrentServer } from '/@/renderer/store';
import { formatSizeString } from '/@/renderer/utils';
import { downloadAlbumFile } from '/@/renderer/utils/download-url';
import { hasFeature } from '/@/shared/api/utils';
import { Icon } from '/@/shared/components/icon/icon';
import { MenuBand, menuBandProps } from '/@/shared/components/menu-sheet/menu-band';
import sheet from '/@/shared/components/menu-sheet/menu-sheet.module.css';
import { Popover } from '/@/shared/components/popover/popover';
import {
    AlbumFileEntry,
    AlbumFilesResponse,
    LibraryItem,
    Song,
} from '/@/shared/types/domain-types';
import { ServerFeature } from '/@/shared/types/features-types';

interface FileListProps {
    files: AlbumFileEntry[];
    onPreview: (token: string) => void;
    serverId: string;
}

const FileListBase = ({ files, onPreview, serverId }: FileListProps) => {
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
                    <span>{directory}</span>
                    <span className={sheet.leader} />
                    <span className={styles.size}>{entries.length}</span>
                </div>
            )}
            {entries.map((file) => {
                const size = formatSizeString(file.size);
                const download = () => downloadAlbumFile(serverId, file.token);
                const downloadLabel = t('page.albumDetail.downloadFile', { name: file.name, size });
                const preview = getPreviewKind(file);
                return (
                    <div className={styles.row} key={file.token}>
                        <button
                            aria-label={
                                preview
                                    ? t('page.albumDetail.previewFile', { name: file.name })
                                    : downloadLabel
                            }
                            className={styles.file}
                            onClick={preview ? () => onPreview(file.token) : download}
                            title={file.name}
                            type="button"
                        >
                            <span className={styles.name}>
                                {file.name.slice(directory ? directory.length + 1 : 0)}
                            </span>
                            <span className={sheet.leader} />
                            <span className={styles.size}>{size}</span>
                            {!preview && <Icon icon="download" size={16} />}
                        </button>
                        {preview && (
                            <button
                                aria-label={downloadLabel}
                                className={styles.download}
                                onClick={download}
                                title={downloadLabel}
                                type="button"
                            >
                                <Icon icon="download" size={16} />
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
    ));
};

const FileList = memo(FileListBase);

const combineFiles = (results: UseQueryResult<AlbumFilesResponse>[]) => {
    // Count a shared download only once across disc directories.
    const seen = new Set<string>();
    const files = results.map(({ data }) =>
        data?.filter(({ token }) => {
            if (seen.has(token)) return false;
            seen.add(token);
            return true;
        }),
    );
    return {
        count: seen.size,
        files,
        pending: results.some((result) => result.isPending || result.isFetching),
        retries: results
            .filter((result) => result.isError && !result.isFetching)
            .map((result) => result.refetch),
    };
};

interface AlbumFilesProps {
    imageId?: null | string;
    previewTarget: RefObject<HTMLDivElement | null>;
    serverId: string;
    songs: Song[];
}

export const AlbumFiles = ({ imageId, previewTarget, serverId, songs }: AlbumFilesProps) => {
    const { t } = useTranslation();
    const server = useCurrentServer();
    const [opened, setOpened] = useState(false);
    const [selected, setSelected] = useState<string>();
    const [closing, setClosing] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const openPreview = useCallback((token: string) => {
        setOpened(false);
        setClosing(false);
        setSelected(token);
    }, []);
    const removePreview = useCallback(() => setSelected(undefined), []);
    const imageUrl = useItemImageUrl({
        id: imageId || undefined,
        itemType: LibraryItem.ALBUM,
        serverId,
        type: 'table',
    });
    const color = useCoverColor(imageUrl, opened);
    const supported = server?.id === serverId && hasFeature(server, ServerFeature.ALBUM_FILES);
    // The extension takes a directory ID. Different discs may live in different directories.
    const { folders, queries } = useMemo(() => {
        const paths = new Map<string, string>();
        if (supported) {
            for (const { folderId, path } of songs) {
                if (folderId && folderId !== '0' && !paths.has(folderId)) {
                    paths.set(folderId, path?.split(/[\\/]/).at(-2) || folderId);
                }
            }
        }
        const folders = Array.from(paths, ([id, name]) => ({ id, name }));
        return {
            folders,
            queries: folders.map(({ id }) => folderQueries.albumFiles({ query: { id }, serverId })),
        };
    }, [serverId, songs, supported]);

    const { count, files, pending, retries } = useQueries({ combine: combineFiles, queries });
    const previews = useMemo(
        () =>
            files.flatMap(
                (entries, index) =>
                    entries?.flatMap<PreviewFile>((file) => {
                        const kind = getPreviewKind(file);
                        const label =
                            folders.length > 1 ? `${folders[index].name}/${file.name}` : file.name;
                        return kind ? [{ file, kind, label }] : [];
                    }) ?? [],
            ),
        [files, folders],
    );
    const index = previews.findIndex(({ file }) => file.token === selected);
    if (selected && index < 0) setSelected(undefined);
    if (!count && !retries.length && !(opened && pending)) {
        // A retry can resolve empty. Keep the next library refresh from reopening the popover.
        if (opened) setOpened(false);
        return null;
    }

    const title = t('page.albumDetail.files');
    const band: MenuBand = { color, note: count, title, variant: 'slim' };
    return (
        <>
            <Popover
                middlewares={{ shift: { padding: 12 }, size: { padding: 12 } }}
                onChange={setOpened}
                opened={opened}
                position="bottom-end"
                returnFocus={!selected || closing}
                trapFocus
                width="min(490px, calc(100vw - 24px))"
            >
                <Popover.Target>
                    <button
                        className={styles.trigger}
                        onClick={() => setOpened(!opened)}
                        ref={trigger}
                        type="button"
                    >
                        <Icon icon="paperclip" size={16} />
                        {count ? t('entity.fileWithCount', { count }) : title}
                    </button>
                </Popover.Target>
                <Popover.Dropdown
                    aria-label={title}
                    className={styles.dropdown}
                    {...menuBandProps(band)}
                >
                    <MenuBand {...band} />
                    <div className={styles.list}>
                        {files.map((data, index) =>
                            data?.length ? (
                                <div key={folders[index].id}>
                                    {folders.length > 1 && (
                                        <div className={styles.directory}>
                                            {folders[index].name}
                                        </div>
                                    )}
                                    <FileList
                                        files={data}
                                        onPreview={openPreview}
                                        serverId={serverId}
                                    />
                                </div>
                            ) : null,
                        )}
                        {pending && (
                            <div className={styles.directory}>
                                {t('page.albumDetail.loadingFiles')}
                            </div>
                        )}
                        {!!retries.length && (
                            <button
                                className={styles.file}
                                onClick={() => retries.forEach((retry) => retry())}
                                type="button"
                            >
                                {t('error.genericError')} · {t('common.retry')}
                            </button>
                        )}
                    </div>
                </Popover.Dropdown>
            </Popover>
            {index >= 0 &&
                previewTarget.current &&
                createPortal(
                    <AlbumFilePreview
                        closing={closing}
                        files={previews}
                        index={index}
                        onClose={() => {
                            setClosing(true);
                            requestAnimationFrame(() =>
                                trigger.current?.focus({ preventScroll: true }),
                            );
                        }}
                        onClosed={removePreview}
                        onSelect={setSelected}
                        serverId={serverId}
                    />,
                    previewTarget.current,
                )}
        </>
    );
};
