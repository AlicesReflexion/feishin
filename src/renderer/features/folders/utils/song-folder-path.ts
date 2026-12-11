import type { FolderPathItem } from '/@/renderer/features/folders/hooks/use-folder-list-filters';
import type { Folder } from '/@/shared/types/domain-types';

export const isAbsoluteSongPath = (path: string) => /^(?:[a-z]:)?[\\/]/i.test(path);

export const getSongFolderPath = async (
    path: string,
    folderId: string,
    getFolder: (id: string) => Promise<Pick<Folder, 'parentId'>>,
): Promise<FolderPathItem[]> => {
    // Gonic's library root has its own ID, but Feishin starts at its children.
    const names = path.split(/[\\/]/).slice(0, -1).filter(Boolean);
    const folders: FolderPathItem[] = [];
    let id: string | undefined = folderId;

    while (id && id !== '0' && !folders.some((folder) => folder.id === id)) {
        folders.unshift({ id, name: names.pop() || '~' });
        if (!names.length) break;
        id = (await getFolder(id)).parentId;
    }

    return folders;
};
