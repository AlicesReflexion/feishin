import type { CSSProperties } from 'react';

import clsx from 'clsx';
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './track-trail.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { TrackUnderline } from '/@/renderer/features/albums/components/track-underline';
import { Handwriting } from '/@/renderer/features/shared/components/handwriting/handwriting';
import { layoutNote } from '/@/renderer/features/shared/components/handwriting/note-layout';
import {
    Axis,
    drawLink,
    EMPTY_SLEEVES,
    MAX_NOTE_HEIGHT,
    placeNote,
    positionNote,
    seedOf,
    SLEEVE,
} from '/@/renderer/features/songs/components/trail/trail-layout';
import { getSongYear } from '/@/renderer/features/songs/components/trail/trail-notes';
import { TrailStep } from '/@/renderer/features/songs/store/trail.store';
import { typeset } from '/@/renderer/utils/typeset';
import { HeartSticker } from '/@/shared/components/icon/detail-icons';
import { albumArtProps } from '/@/shared/components/image/album-art';
import { LibraryItem, Song } from '/@/shared/types/domain-types';

// From the title to the sleeve, and to the edge of the page
const LABEL_GAP = 18;

export const getPose = ({ albumId, imageId }: Song) => albumArtProps(imageId || albumId).style;

interface TrailRowProps {
    axis: Axis;
    hasHeart: boolean;
    // Its cover has just come back from the spot
    hasLanded: boolean;
    // Whether the pen draws a line to the next song
    hasLine: boolean;
    hasSleeve: boolean;
    imageSize?: number;
    isCurrent: boolean;
    // Whether the player has it
    isLoaded: boolean;
    // It has just shown up, or the next one has
    isNew: boolean;
    isNextNew: boolean;
    isWriting: boolean;
    // Of the sleeve of the next song
    nextX: number;
    // How that one is related, once it is known
    note?: string;
    noteSize: number;
    onPlay: (step: TrailStep) => void;
    onWritten: () => void;
    step: TrailStep;
    top: number;
    x: number;
}

export const TrailRow = memo(
    ({
        axis,
        hasHeart,
        hasLanded,
        hasLine,
        hasSleeve,
        imageSize,
        isCurrent,
        isLoaded,
        isNew,
        isNextNew,
        isWriting,
        nextX,
        note,
        noteSize,
        onPlay,
        onWritten,
        step,
        top,
        x,
    }: TrailRowProps) => {
        const { t } = useTranslation();
        const { song } = step;
        const seed = seedOf(step);
        const year = getSongYear(song);
        // Towards the middle of the page
        const isLeft = x > axis.width / 2;
        const space = (isLeft ? x : axis.width - x) - SLEEVE / 2 - LABEL_GAP;
        const label: CSSProperties = {
            left: isLeft ? 0 : axis.width - space,
            width: space,
        };
        const play = () => onPlay(step);

        return (
            <div
                className={styles.row}
                data-current={isCurrent || undefined}
                data-landed={hasLanded || undefined}
                data-loaded={isLoaded || undefined}
                data-new={isNew || undefined}
                style={{ top }}
            >
                {hasSleeve ? (
                    <button
                        aria-hidden
                        className={styles.sleeve}
                        onClick={play}
                        style={{ ...getPose(song), left: x - SLEEVE / 2 }}
                        tabIndex={-1}
                        type="button"
                    >
                        <ItemImage
                            enableDebounce={false}
                            explicitStatus={song.explicitStatus}
                            framed
                            id={song.imageId}
                            itemType={LibraryItem.SONG}
                            serverId={song._serverId}
                            size={imageSize}
                            src={song.imageUrl}
                            thumbHash={song.thumbHash}
                        />
                    </button>
                ) : (
                    <svg aria-hidden className={styles.drawing} style={{ left: x }}>
                        <path
                            className={styles.emptySleeve}
                            d={EMPTY_SLEEVES[seed % EMPTY_SLEEVES.length]}
                        />
                    </svg>
                )}
                {hasHeart && (
                    <HeartSticker
                        className={styles.heart}
                        seed={seed >>> 4}
                        // On one of the corners
                        style={{
                            left: x + (seed & 1 ? SLEEVE : -SLEEVE) / 2,
                            top: (seed & 2 ? SLEEVE : -SLEEVE) / 2,
                        }}
                    />
                )}
                <button
                    aria-current={isCurrent || undefined}
                    aria-label={t('page.trackTrail.playStep', { title: song.name })}
                    className={clsx(styles.label, isLeft && styles.left)}
                    onClick={play}
                    style={label}
                    type="button"
                >
                    <span className={styles.title}>
                        <span className={styles.name}>{typeset(song.name)}</span>
                        {isLoaded && <TitleUnderline song={song} space={space} />}
                    </span>
                    <span className={styles.facts}>
                        {typeset(song.artistName || song.albumArtistName)}
                        {year && <span className={styles.year}>{year}</span>}
                    </span>
                </button>
                {hasLine && note && !isWriting && (
                    <svg aria-hidden className={styles.drawing}>
                        <path
                            className={clsx(styles.link, isNextNew && styles.draw)}
                            d={drawLink(x, nextX)}
                            pathLength={1}
                        />
                    </svg>
                )}
                {note && (
                    <Note
                        axis={axis}
                        hasLine={hasLine}
                        isWriting={isWriting}
                        nextX={nextX}
                        onWritten={onWritten}
                        size={noteSize}
                        text={note}
                        x={x}
                    />
                )}
            </div>
        );
    },
);

TrailRow.displayName = 'TrailRow';

// Below the last line of the title, and only as wide as that. Keyed like the album page, so both show
// the same one.
const TitleUnderline = ({ song, space }: { song: Song; space: number }) => {
    const element = useRef<HTMLSpanElement>(null);
    const [line, setLine] = useState<CSSProperties>();
    useLayoutEffect(() => {
        const measure = () => {
            const title = element.current?.parentElement;
            if (!title) return;
            const text = document.createRange();
            text.selectNodeContents(title.firstElementChild!);
            const box = title.getBoundingClientRect();
            // Lines that don't fit are still there, only hidden
            const last = [...text.getClientRects()].findLast(
                ({ bottom }) => bottom < box.bottom + 6,
            );
            if (last) setLine({ left: last.left - box.left, width: last.width });
        };
        measure();
        void document.fonts.ready.then(measure);
    }, [song.name, space]);

    return (
        <span className={styles.underline} ref={element} style={line}>
            {line && <TrackUnderline trackKey={`${song._serverId}:${song.id}`} />}
        </span>
    );
};

interface NoteProps extends Pick<
    TrailRowProps,
    'axis' | 'hasLine' | 'isWriting' | 'nextX' | 'onWritten' | 'x'
> {
    size: number;
    text: string;
}

const Note = ({ axis, hasLine, isWriting, nextX, onWritten, size, text, x }: NoteProps) => {
    const { note, position } = useMemo(() => {
        const { width } = layoutNote(text, size, Infinity);
        const place = placeNote(x, nextX, axis, width, hasLine);
        let note = layoutNote(text, size, place.room);
        for (let small = size; note.height > MAX_NOTE_HEIGHT && small > 12; small *= 0.9) {
            note = layoutNote(text, small, place.room);
        }
        return { note, position: positionNote(place, nextX, axis, note) };
    }, [axis, hasLine, nextX, size, text, x]);

    return (
        <div className={styles.note} style={{ left: position.x, top: position.y }}>
            <Handwriting isWriting={isWriting} note={note} onWritten={onWritten} />
        </div>
    );
};
