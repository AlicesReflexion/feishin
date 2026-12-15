import type { PDFDocumentProxy } from 'pdfjs-dist';

import pdfUrl from 'pdfjs-dist/build/pdf.min.mjs?url';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

import { api } from '/@/renderer/api';
import { getFileExtension } from '/@/shared/components/icon/file-type-icons';
import { AlbumFileEntry } from '/@/shared/types/domain-types';

export const getPreviewKind = ({ contentType, name }: AlbumFileEntry) => {
    const ext = getFileExtension(name);
    const mime = contentType?.split(';')[0].toLowerCase();
    if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
    if (
        ['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'].includes(ext) ||
        /^image\/(jpeg|png|gif|webp|bmp|avif|svg\+xml)$/.test(mime)
    )
        return 'image';
    if (['cue', 'log', 'lrc', 'md', 'nfo', 'txt'].includes(ext) || mime === 'text/plain')
        return 'text';
    return null;
};

export type FileContent = { image: string } | { pdf: PDFDocumentProxy } | { text: string };

export interface PreviewFile {
    file: AlbumFileEntry;
    kind: NonNullable<ReturnType<typeof getPreviewKind>>;
    label: string;
}

export class PreviewTooLargeError extends Error {}

const decodeText = (data: Uint8Array) => {
    // Exact Audio Copy also writes UTF-16 logs and legacy Windows cue sheets.
    if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder('utf-16le').decode(data);
    if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder('utf-16be').decode(data);
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(data);
    } catch {
        return new TextDecoder('windows-1252').decode(data);
    }
};

export async function loadFileContent(
    serverId: string,
    file: AlbumFileEntry,
    kind: PreviewFile['kind'],
    signal: AbortSignal,
): Promise<FileContent> {
    const limit = (kind === 'text' ? 2 : 128) * 1024 * 1024;
    if (file.size > limit) throw new PreviewTooLargeError();
    const url = api.controller.getAlbumFileDownloadUrl({
        apiClientProps: { serverId },
        query: { token: file.token },
    });
    if (!url) throw new Error('Missing album file URL');
    const response = await fetch(url, { signal });
    if (Number(response.headers.get('content-length')) > limit) throw new PreviewTooLargeError();
    if (
        !response.ok ||
        /^(text\/html|(?:text|application)\/xml|application\/json)/i.test(
            response.headers.get('content-type') ?? '',
        )
    ) {
        throw new Error('Invalid album file response');
    }
    const blob = await response.blob();
    signal.throwIfAborted();
    if (blob.size > limit) throw new PreviewTooLargeError();
    if (kind === 'image') {
        const image = URL.createObjectURL(blob);
        signal.addEventListener('abort', () => URL.revokeObjectURL(image), { once: true });
        return { image };
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    signal.throwIfAborted();
    if (kind === 'text') return { text: decodeText(bytes) };

    // Serve both modules as local assets. A direct worker also works on Electron's file: origin.
    const pdfjs: typeof import('pdfjs-dist') = await import(/* @vite-ignore */ pdfUrl);
    signal.throwIfAborted();
    const port = new Worker(workerUrl, { type: 'module' });
    const worker = pdfjs.PDFWorker.create({ port });
    const assets = new URL('assets/pdfjs/', document.baseURI).href;
    const task = pdfjs.getDocument({
        cMapUrl: assets + 'cmaps/',
        data: bytes,
        iccUrl: assets + 'iccs/',
        standardFontDataUrl: assets + 'standard_fonts/',
        wasmUrl: assets + 'wasm/',
        worker,
    });
    signal.addEventListener(
        'abort',
        () => {
            void task.destroy().finally(() => {
                worker.destroy();
                port.terminate();
            });
        },
        { once: true },
    );
    return { pdf: await task.promise };
}
