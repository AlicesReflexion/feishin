import { forwardRef, type ReactNode, type SVGProps } from 'react';

// Custom file-type glyphs for album supplementary files. Page outline follows
// currentColor (theme aware); the accent glyph uses a fixed color so each type
// stays recognizable at 24-72px. Accents are mid-tone so they read on both
// dark and light backgrounds.
const ACCENT = {
    cue: '#8b5cf6',
    image: '#10b981',
    log: '#f59e0b',
    pdf: '#ef4444',
    text: '#3b82f6',
} as const;

type FileTypeIconProps = Omit<SVGProps<SVGSVGElement>, 'fill' | 'ref'> & {
    fill?: unknown;
    size?: number | string;
    title?: string;
};

// Page with folded top-right corner on a 24x24 grid.
const PAGE_PATH = 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z';
const FOLD_PATH = 'M14 2v4a2 2 0 0 0 2 2h4';

function createFileTypeIcon(displayName: string, glyph?: ReactNode) {
    const Component = forwardRef<SVGSVGElement, FileTypeIconProps>(
        // `fill` is dropped: Icon forwards its color token there, which is not a valid SVG paint.
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        ({ fill, size, strokeWidth = 2, title, ...props }, ref) => (
            <svg
                aria-hidden={title ? undefined : true}
                fill="none"
                height={size ?? '1em'}
                ref={ref}
                role={title ? 'img' : undefined}
                viewBox="0 0 24 24"
                width={size ?? '1em'}
                xmlns="http://www.w3.org/2000/svg"
                {...props}
            >
                {title && <title>{title}</title>}
                <g
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={strokeWidth}
                >
                    <path d={PAGE_PATH} />
                    <path d={FOLD_PATH} />
                </g>
                {glyph}
            </svg>
        ),
    );
    Component.displayName = displayName;
    return Component;
}

export const FileGenericIcon = createFileTypeIcon('FileGenericIcon');

export const FileImageIcon = createFileTypeIcon(
    'FileImageIcon',
    <g fill={ACCENT.image}>
        <circle cx="9" cy="11.5" r="1.75" />
        <path d="M6.5 19 10 14.5l2.25 2.25L14.5 13.5 17.5 19z" />
    </g>,
);

export const FilePdfIcon = createFileTypeIcon(
    'FilePdfIcon',
    <rect fill={ACCENT.pdf} height="6" rx="1.5" width="16" x="2" y="12.5" />,
);

export const FileLogIcon = createFileTypeIcon(
    'FileLogIcon',
    <g fill="none" stroke={ACCENT.log} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}>
        <path d="m7.5 12.5 1.25 1.25 2.25-2.5" />
        <path d="M13 12.5h3" />
        <path d="m7.5 17.5 1.25 1.25 2.25-2.5" />
        <path d="M13 17.5h3" />
    </g>,
);

export const FileCueIcon = createFileTypeIcon(
    'FileCueIcon',
    <g>
        <circle cx="12" cy="15" fill="none" r="4" stroke={ACCENT.cue} strokeWidth={2} />
        <circle cx="12" cy="15" fill={ACCENT.cue} r="1.25" />
    </g>,
);

export const FileTextIcon = createFileTypeIcon(
    'FileTextIcon',
    <g fill="none" stroke={ACCENT.text} strokeLinecap="round" strokeWidth={2}>
        <path d="M8 12h8" />
        <path d="M8 15.5h8" />
        <path d="M8 19h5" />
    </g>,
);

export type AlbumFileIconKey =
    'fileCue' | 'fileGeneric' | 'fileImage' | 'fileLog' | 'filePdf' | 'fileText';

const EXTENSION_ICON = new Map<string, AlbumFileIconKey>(
    Object.entries({
        bmp: 'fileImage',
        cue: 'fileCue',
        gif: 'fileImage',
        jpeg: 'fileImage',
        jpg: 'fileImage',
        log: 'fileLog',
        md: 'fileText',
        nfo: 'fileText',
        pdf: 'filePdf',
        png: 'fileImage',
        svg: 'fileImage',
        tif: 'fileImage',
        tiff: 'fileImage',
        txt: 'fileText',
        webp: 'fileImage',
    } satisfies Record<string, AlbumFileIconKey>),
);

// Maps a relative path to an AppIcon key, falling back to the generic icon.
export function getAlbumFileIcon(path: string): AlbumFileIconKey {
    return EXTENSION_ICON.get(getFileExtension(path)) ?? 'fileGeneric';
}

// Lowercase extension of the last path segment of `Scans/01.jpg` (no dot), or ''
// for none. Dotted directories (`Dir.v1/README`), dotfiles (`.htaccess`) and
// trailing dots (`file.`) have no extension.
export function getFileExtension(path: string): string {
    const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
    const dot = name.lastIndexOf('.');
    return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase();
}
