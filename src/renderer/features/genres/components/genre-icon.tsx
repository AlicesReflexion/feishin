import { findIcon } from '/@/renderer/features/genres/utils/genre-look';
import { Drawing } from '/@/shared/components/icon/drawing';

interface GenreIconProps {
    // The genre and those above it, the main one first
    path: string[];
    size: number;
}

export const GenreIcon = ({ path, size }: GenreIconProps) => (
    <Drawing data-genre-icon={path.at(-1)} shapes={findIcon(path)} width={size} />
);
