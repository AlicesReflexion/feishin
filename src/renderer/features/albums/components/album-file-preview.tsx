import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './album-file-preview.module.css';

import {
    FileContent,
    loadFileContent,
    PreviewFile,
} from '/@/renderer/features/albums/components/album-file-content';
import { useShouldPadTitlebar } from '/@/renderer/hooks/use-should-pad-titlebar';
import { formatSizeString } from '/@/renderer/utils';
import { downloadAlbumFile } from '/@/renderer/utils/download-url';
import { getAlbumFileIcon, getFileExtension } from '/@/shared/components/icon/file-type-icons';
import { AppIconSelection, Icon } from '/@/shared/components/icon/icon';
import { Popover } from '/@/shared/components/popover/popover';
import { Spinner } from '/@/shared/components/spinner/spinner';

interface ControlProps {
    disabled?: boolean;
    icon: AppIconSelection;
    label: string;
    onClick: () => void;
    pressed?: boolean;
}

interface PreviewProps {
    files: PreviewFile[];
    index: number;
    onClose: () => void;
    onSelect: (token: string) => void;
    serverId: string;
}

const Control = ({ disabled, icon, label, onClick, pressed }: ControlProps) => (
    <button
        aria-label={label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
        title={label}
        type="button"
    >
        <Icon icon={icon} size={18} />
    </button>
);

const PdfPage = ({
    name,
    onError,
    page,
    pdf,
}: {
    name: string;
    onError: (failed: boolean) => void;
    page: number;
    pdf: PDFDocumentProxy;
}) => {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        let cancelled = false;
        let render: RenderTask | undefined;
        const draw = async () => {
            const sheet = await pdf.getPage(page);
            const target = canvas.current;
            if (cancelled || !target) return;
            const { height, width } = sheet.getViewport({ scale: 1 });
            // Keep a bounded backing canvas while CSS handles zoom and sidebar resizing.
            const viewport = sheet.getViewport({ scale: 2400 / Math.max(height, width) });
            target.width = viewport.width;
            target.height = viewport.height;
            target.style.setProperty('--aspect', String(width / height));
            try {
                render = sheet.render({ canvas: target, viewport });
                await render.promise;
                if (!cancelled) setReady(true);
            } finally {
                sheet.cleanup();
            }
        };
        void draw().catch(() => {
            if (!cancelled) onError(true);
        });
        return () => {
            cancelled = true;
            render?.cancel();
        };
    }, [onError, page, pdf]);
    return (
        <>
            {!ready && <Spinner />}
            <canvas aria-label={name} hidden={!ready} ref={canvas} role="img" />
        </>
    );
};

export const AlbumFilePreview = ({ files, index, onClose, onSelect, serverId }: PreviewProps) => {
    const { t } = useTranslation();
    const padTitlebar = useShouldPadTitlebar();
    const [expanded, setExpanded] = useState(false);
    const [picker, setPicker] = useState(false);
    const current = files[index];
    const { file, kind } = current;
    const name = file.name.split(/[\\/]/).pop()!;
    const size = formatSizeString(file.size);
    const [attempt, setAttempt] = useState(0);
    const [content, setContent] = useState<FileContent>();
    const [failed, setFailed] = useState(false);
    const [page, setPage] = useState(1);
    const [zoom, setZoom] = useState(1);
    const [font, setFont] = useState(12);
    const [wrap, setWrap] = useState(true);
    const panel = useRef<HTMLElement>(null);
    const viewport = useRef<HTMLDivElement>(null);
    const text = kind === 'text';
    const pages = content && 'pdf' in content ? content.pdf.numPages : 0;
    const isPdf = kind === 'pdf';
    const single = files.length === 1;

    useEffect(() => {
        const controller = new AbortController();
        setContent(undefined);
        setFailed(false);
        setPage(1);
        setZoom(1);
        panel.current?.focus({ preventScroll: true });
        void loadFileContent(serverId, file, kind, controller.signal).then(
            (value) => {
                if (!controller.signal.aborted) setContent(value);
            },
            () => {
                if (!controller.signal.aborted) setFailed(true);
            },
        );
        return () => controller.abort();
    }, [attempt, file, kind, serverId]);

    useEffect(() => {
        viewport.current?.scrollTo(0, 0);
    }, [file, page]);

    const step = (delta: number) => {
        if (isPdf && pages) {
            setPage((p) => Math.max(1, Math.min(pages, p + delta)));
        } else if (!single) {
            onSelect(files[(index + delta + files.length) % files.length].file.token);
        }
    };
    const changeZoom = (delta: number) => {
        if (text) setFont(font + delta);
        else setZoom(zoom + delta / 2);
    };
    const toggleZoom = () => setZoom(zoom === 1 ? 2 : 1);

    return (
        <aside
            aria-label={t('page.albumDetail.files')}
            className={styles.panel}
            data-expanded={expanded || undefined}
            data-padded={padTitlebar || undefined}
            onKeyDown={(event) => {
                if (picker || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
                    return;
                if (event.key === 'Escape') onClose();
                else if (event.key === 'ArrowLeft') step(-1);
                else if (event.key === 'ArrowRight') step(1);
                else return;
                event.preventDefault();
                event.stopPropagation();
            }}
            ref={panel}
            tabIndex={-1}
        >
            <div className={styles.header}>
                <Popover
                    middlewares={{ shift: { padding: 12 }, size: { padding: 12 } }}
                    onChange={setPicker}
                    opened={picker}
                    position="bottom-start"
                    returnFocus
                    trapFocus
                    width="min(380px, calc(100vw - 24px))"
                >
                    <Popover.Target>
                        <button
                            className={styles.name}
                            onClick={() => setPicker(!picker)}
                            title={current.label}
                            type="button"
                        >
                            <span>{name}</span>
                            <Icon icon="arrowDownS" size={16} />
                        </button>
                    </Popover.Target>
                    <Popover.Dropdown
                        aria-label={t('page.albumDetail.files')}
                        className={styles.picker}
                        p={6}
                    >
                        {files.map(({ file: item, label }) => (
                            <button
                                aria-current={file.token === item.token}
                                key={item.token}
                                onClick={() => {
                                    setPicker(false);
                                    onSelect(item.token);
                                }}
                                type="button"
                            >
                                <Icon icon={getAlbumFileIcon(item.name)} size={17} />
                                {label}
                            </button>
                        ))}
                    </Popover.Dropdown>
                </Popover>
                <Control
                    icon="download"
                    label={t('page.albumDetail.downloadFile', { name: file.name, size })}
                    onClick={() => downloadAlbumFile(serverId, file.token)}
                />
                <Control
                    icon={expanded ? 'shrink' : 'expand'}
                    label={t(expanded ? 'common.collapse' : 'common.expand')}
                    onClick={() => setExpanded(!expanded)}
                />
                <Control icon="x" label={t('common.close')} onClick={onClose} />
            </div>
            <div
                className={styles.viewport}
                data-text={text || undefined}
                ref={viewport}
                style={{ '--zoom': zoom } as React.CSSProperties}
            >
                {failed ? (
                    <div className={styles.failure} role="alert">
                        {t('page.albumDetail.previewError')}
                        <button onClick={() => setAttempt(attempt + 1)} type="button">
                            {t('common.retry')}
                        </button>
                    </div>
                ) : !content ? (
                    <Spinner />
                ) : 'text' in content ? (
                    <pre style={{ fontSize: font, whiteSpace: wrap ? 'pre-wrap' : 'pre' }}>
                        {content.text}
                    </pre>
                ) : (
                    <button
                        aria-label={t(
                            zoom === 1 ? 'page.albumDetail.zoomIn' : 'page.albumDetail.fitToWindow',
                        )}
                        className={styles.media}
                        data-zoomed={zoom !== 1 || undefined}
                        onClick={toggleZoom}
                        type="button"
                    >
                        {'image' in content ? (
                            <img
                                alt={name}
                                decoding="async"
                                onError={() => setFailed(true)}
                                onLoad={({ currentTarget: img }) =>
                                    img.style.setProperty(
                                        '--aspect',
                                        String(img.naturalWidth / img.naturalHeight),
                                    )
                                }
                                src={content.image}
                            />
                        ) : (
                            <PdfPage
                                key={page}
                                name={name}
                                onError={setFailed}
                                page={page}
                                pdf={content.pdf}
                            />
                        )}
                    </button>
                )}
            </div>
            <div className={styles.caption}>
                {(getFileExtension(name) || file.contentType).toUpperCase()} · {size}
            </div>
            <div className={styles.controls}>
                <Control
                    disabled={pages ? page === 1 : single}
                    icon="arrowLeftS"
                    label={t(
                        pages ? 'page.albumDetail.previousPage' : 'page.albumDetail.previousFile',
                    )}
                    onClick={() => step(-1)}
                />
                <span aria-live="polite">
                    {pages
                        ? t('page.albumDetail.pageNumber', { count: pages, page })
                        : `${index + 1} / ${files.length}`}
                </span>
                <Control
                    disabled={pages ? page === pages : single}
                    icon="arrowRightS"
                    label={t(pages ? 'page.albumDetail.nextPage' : 'page.albumDetail.nextFile')}
                    onClick={() => step(1)}
                />
                <Control
                    disabled={text ? font <= 9 : zoom <= 0.5}
                    icon="minus"
                    label={t('page.albumDetail.zoomOut')}
                    onClick={() => changeZoom(-1)}
                />
                <button
                    onClick={() => (text ? setFont(12) : setZoom(1))}
                    title={t(
                        text ? 'page.albumDetail.resetTextSize' : 'page.albumDetail.fitToWindow',
                    )}
                    type="button"
                >
                    {text
                        ? `${font} px`
                        : zoom === 1
                          ? t('page.albumDetail.fit')
                          : `${zoom * 100}%`}
                </button>
                <Control
                    disabled={text ? font >= 28 : zoom >= 4}
                    icon="plus"
                    label={t('page.albumDetail.zoomIn')}
                    onClick={() => changeZoom(1)}
                />
                {text && (
                    <Control
                        icon="wrapText"
                        label={t('page.albumDetail.wrapLines')}
                        onClick={() => setWrap(!wrap)}
                        pressed={wrap}
                    />
                )}
            </div>
        </aside>
    );
};
