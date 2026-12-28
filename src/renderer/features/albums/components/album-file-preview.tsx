import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './album-file-preview.module.css';

import {
    FileContent,
    loadFileContent,
    PreviewFile,
    PreviewTooLargeError,
} from '/@/renderer/features/albums/components/album-file-content';
import { formatSizeString } from '/@/renderer/utils';
import { downloadAlbumFile } from '/@/renderer/utils/download-url';
import { getAlbumFileIcon, getFileExtension } from '/@/shared/components/icon/file-type-icons';
import { AppIconSelection, Icon } from '/@/shared/components/icon/icon';
import { Popover } from '/@/shared/components/popover/popover';
import { Spinner } from '/@/shared/components/spinner/spinner';

interface ControlProps {
    className?: string;
    disabled?: boolean;
    icon: AppIconSelection;
    label: string;
    onClick: () => void;
    pressed?: boolean;
}

interface PreviewProps {
    closing: boolean;
    files: PreviewFile[];
    index: number;
    onClose: () => void;
    /** Once it is out of view. Has to be stable. */
    onClosed: () => void;
    onSelect: (token: string) => void;
    serverId: string;
}

const Control = ({ className, disabled, icon, label, onClick, pressed }: ControlProps) => (
    <button
        aria-label={label}
        aria-pressed={pressed}
        className={className}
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
    onError: () => void;
    page: number;
    pdf: PDFDocumentProxy;
}) => {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        let cancelled = false;
        let render: RenderTask | undefined;
        const target = canvas.current!;
        const draw = async () => {
            const sheet = await pdf.getPage(page);
            try {
                if (cancelled) return;
                const { height, width } = sheet.getViewport({ scale: 1 });
                // Keep a bounded backing canvas while CSS handles zoom and sidebar resizing.
                const viewport = sheet.getViewport({ scale: 2400 / Math.max(height, width) });
                target.width = Math.max(1, Math.round(viewport.width));
                target.height = Math.max(1, Math.round(viewport.height));
                target.style.setProperty('--aspect', String(target.width / target.height));
                render = sheet.render({ canvas: target, viewport });
                await render.promise;
                if (!cancelled) setReady(true);
            } finally {
                sheet.cleanup();
            }
        };
        void draw().catch(() => {
            if (!cancelled) onError();
        });
        return () => {
            cancelled = true;
            render?.cancel();
            target.width = 0;
            target.height = 0;
        };
    }, [onError, page, pdf]);
    return (
        <>
            {!ready && <Spinner />}
            <canvas aria-label={name} hidden={!ready} ref={canvas} role="img" />
        </>
    );
};

export const AlbumFilePreview = ({
    closing,
    files,
    index,
    onClose,
    onClosed,
    onSelect,
    serverId,
}: PreviewProps) => {
    const { t } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    const [picker, setPicker] = useState(false);
    const current = files[index];
    const { file, kind } = current;
    const name = file.name.split(/[\\/]/).pop()!;
    const size = formatSizeString(file.size);
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<{
        token: string;
        value: 'error' | 'tooLarge' | FileContent;
    }>();
    const content = result?.token === file.token ? result.value : undefined;
    const fail = useCallback(() => setResult({ token: file.token, value: 'error' }), [file.token]);
    const [page, setPage] = useState(1);
    const [zoom, setZoom] = useState(1);
    const [font, setFont] = useState(12);
    const [wrap, setWrap] = useState(true);
    const panel = useRef<HTMLElement>(null);
    const viewport = useRef<HTMLDivElement>(null);
    const enterFromEnd = useRef<null | string>(null);
    const text = kind === 'text';
    const pages = typeof content === 'object' && 'pdf' in content ? content.pdf.numPages : 0;
    const loadingPdf = kind === 'pdf' && !content;
    const previousPage = pages > 0 && page > 1;
    const nextPage = page < pages;
    const single = files.length === 1;

    useEffect(() => {
        const controller = new AbortController();
        const startOnLastPage = enterFromEnd.current === file.token;
        enterFromEnd.current = null;
        setResult(undefined);
        setPage(1);
        setZoom(1);
        panel.current?.focus({ preventScroll: true });
        void loadFileContent(serverId, file, kind, controller.signal).then(
            (value) => {
                if (controller.signal.aborted) return;
                if ('pdf' in value && startOnLastPage) {
                    setPage(value.pdf.numPages);
                }
                setResult({ token: file.token, value });
            },
            (error) => {
                if (controller.signal.aborted) return;
                controller.abort();
                setResult({
                    token: file.token,
                    value: error instanceof PreviewTooLargeError ? 'tooLarge' : 'error',
                });
            },
        );
        return () => controller.abort();
    }, [attempt, file, kind, serverId]);

    useEffect(() => {
        viewport.current?.scrollTo(0, 0);
    }, [file, page]);

    // The page below stays visible until the slide is over. There is none with reduced motion.
    const [settled, setSettled] = useState(false);
    useLayoutEffect(() => {
        let current = true;
        setSettled(false);
        const slides = panel.current!.getAnimations().map((slide) => slide.finished);
        void Promise.allSettled(slides).then(() => {
            if (!current) return;
            if (closing) onClosed();
            else setSettled(true);
        });
        return () => {
            current = false;
        };
    }, [closing, onClosed]);

    const step = (delta: number) => {
        if (loadingPdf) return;
        if (delta < 0 ? previousPage : nextPage) {
            setPage(page + delta);
        } else if (!single) {
            const { token } = files[(index + delta + files.length) % files.length].file;
            enterFromEnd.current = delta < 0 ? token : null;
            onSelect(token);
        }
    };
    const changeZoom = (delta: number) => {
        if (text) setFont(font + delta);
        else setZoom(zoom + delta / 2);
    };
    const toggleZoom = () => setZoom(zoom === 1 ? 2 : 1);

    return (
        <div
            className={styles.pocket}
            data-expanded={expanded || undefined}
            data-preview={closing ? 'closing' : settled ? 'open' : 'opening'}
        >
            <aside
                aria-label={t('page.albumDetail.files')}
                className={styles.panel}
                onKeyDown={(event) => {
                    if (picker || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
                        return;
                    const view = viewport.current;
                    if (event.key === 'Escape') onClose();
                    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                        view?.scrollBy(0, event.key === 'ArrowUp' ? -64 : 64);
                    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                        const delta = event.key === 'ArrowLeft' ? -1 : 1;
                        const canPan =
                            view &&
                            (delta < 0
                                ? view.scrollLeft > 0
                                : view.scrollLeft + view.clientWidth < view.scrollWidth - 1);
                        if (canPan) view.scrollBy(delta * 64, 0);
                        else step(delta);
                    } else return;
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
                                        enterFromEnd.current = null;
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
                        className={styles.expand}
                        icon={expanded ? 'shrink' : 'expand'}
                        label={t(expanded ? 'common.collapse' : 'common.expand')}
                        onClick={() => setExpanded(!expanded)}
                    />
                    <Control icon="x" label={t('common.close')} onClick={onClose} />
                </div>
                <div
                    className={styles.viewport}
                    data-fit={(typeof content === 'object' && !text && zoom <= 1) || undefined}
                    data-text={text || undefined}
                    ref={viewport}
                    style={{ '--zoom': zoom } as React.CSSProperties}
                >
                    {content === 'tooLarge' ? (
                        <div className={styles.failure} role="alert">
                            {t('page.albumDetail.tooLarge')}
                            <button
                                onClick={() => downloadAlbumFile(serverId, file.token)}
                                type="button"
                            >
                                {t('page.albumDetail.downloadFile', { name, size })}
                            </button>
                        </div>
                    ) : content === 'error' ? (
                        <div className={styles.failure} role="alert">
                            {t('page.albumDetail.previewError')}
                            <button onClick={() => setAttempt(attempt + 1)} type="button">
                                {t('common.retry')}
                            </button>
                        </div>
                    ) : !content ? (
                        <Spinner />
                    ) : 'text' in content ? (
                        <pre data-unwrapped={!wrap || undefined} style={{ fontSize: font }}>
                            {content.text}
                        </pre>
                    ) : (
                        <button
                            aria-label={t(
                                zoom === 1
                                    ? 'page.albumDetail.zoomIn'
                                    : 'page.albumDetail.fitToWindow',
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
                                    onError={fail}
                                    onLoad={({ currentTarget: img }) => {
                                        if (!img.naturalWidth || !img.naturalHeight) return;
                                        img.style.setProperty(
                                            '--aspect',
                                            String(img.naturalWidth / img.naturalHeight),
                                        );
                                    }}
                                    src={content.image}
                                />
                            ) : (
                                <PdfPage
                                    key={page}
                                    name={name}
                                    onError={fail}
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
                        disabled={loadingPdf || (!previousPage && single)}
                        icon="arrowLeftS"
                        label={t(
                            previousPage
                                ? 'page.albumDetail.previousPage'
                                : 'page.albumDetail.previousFile',
                        )}
                        onClick={() => step(-1)}
                    />
                    <span aria-live="polite">
                        {loadingPdf
                            ? '…'
                            : pages
                              ? t('page.albumDetail.pageNumber', { count: pages, page })
                              : `${index + 1} / ${files.length}`}
                    </span>
                    <Control
                        disabled={loadingPdf || (!nextPage && single)}
                        icon="arrowRightS"
                        label={t(
                            nextPage ? 'page.albumDetail.nextPage' : 'page.albumDetail.nextFile',
                        )}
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
                            text
                                ? 'page.albumDetail.resetTextSize'
                                : 'page.albumDetail.fitToWindow',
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
        </div>
    );
};
