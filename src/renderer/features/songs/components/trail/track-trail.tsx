import type { CSSProperties } from 'react';

import uniqBy from 'lodash/uniqBy';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './track-trail.module.css';

import { ItemImage, useItemImageUrl } from '/@/renderer/components/item-image/item-image';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { loadPenFont } from '/@/renderer/features/shared/components/handwriting/pen';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useDetailCoverSize } from '/@/renderer/features/shared/hooks/use-detail-cover-size';
import {
    createAxis,
    placeSteps,
    ROW,
    SLEEVE,
} from '/@/renderer/features/songs/components/trail/trail-layout';
import { getTrailNotes } from '/@/renderer/features/songs/components/trail/trail-notes';
import { getPose, TrailRow } from '/@/renderer/features/songs/components/trail/trail-row';
import { useNextSong } from '/@/renderer/features/songs/components/trail/use-next-song';
import {
    recordOf,
    useTrailLayout,
    useTrailMotion,
} from '/@/renderer/features/songs/components/trail/use-trail-motion';
import { Trail, TrailStep } from '/@/renderer/features/songs/store/trail.store';
import { useFastAverageColor } from '/@/renderer/hooks';
import { PageContext } from '/@/renderer/router/page-context';
import { usePlayerStatus, usePlayerStoreBase } from '/@/renderer/store';
import { Icon } from '/@/shared/components/icon/icon';
import { LibraryItem } from '/@/shared/types/domain-types';
import { PlayerStatus } from '/@/shared/types/types';

// The widest that the artwork of the current song gets, see the stylesheet
const SPOT_WIDTH = 520;
// Of the line, for smaller notes
const NARROW_WIDTH = 640;

interface TrackTrailProps {
    onPlay: (step: TrailStep) => void;
    trail: Trail;
}

// Songs on a line through the years, from the first one at the top to the next one, with a note on
// how each led to the next. The current one is always at the same height, next to its artwork.
export const TrackTrail = ({ onPlay, trail }: TrackTrailProps) => {
    const { t } = useTranslation();
    const { isActive } = useContext(PageContext);
    const { at, reached, steps, view } = trail;
    const current = steps[at];
    // Whether the player has it, even if it is paused
    const isLoaded = usePlayerStoreBase(
        (state) => state.getCurrentSong()?._trailStep === current.id,
    );
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING && isLoaded;
    const { mediaPlay } = usePlayer();
    const canMove = useCallback(
        () =>
            isActive() &&
            !document.hidden &&
            !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        [isActive],
    );

    const [hasFont, setHasFont] = useState(false);
    useEffect(() => void loadPenFont().then(() => setHasFont(true)), []);
    const notes = useMemo(() => {
        const texts = new Map<string, string>();
        if (view === 'favorites' || !hasFont) return texts;
        getTrailNotes(steps).forEach(({ key, values }, id) => texts.set(id, t(key, { ...values })));
        return texts;
    }, [hasFont, steps, t, view]);

    const next = at + 1 < steps.length ? steps[at + 1] : undefined;
    const { last, newStep, onWritten, writing } = useNextSong({
        canMove,
        isLoaded,
        note: next && notes.get(next.id),
        trail,
    });

    const page = useRef<HTMLDivElement>(null);
    const spot = useRef<HTMLDivElement>(null);
    const roll = useRef<HTMLDivElement>(null);
    const covers = useRef(new Map<string, HTMLElement>());
    const layout = useTrailLayout(page, spot, roll);
    const axis = useMemo(() => (layout ? createAxis(layout.width) : undefined), [layout]);
    const places = useMemo(() => axis && placeSteps(steps, axis), [axis, steps]);
    const { away, back, flying, follow, land, landed, onScroll, rows } = useTrailMotion({
        canMove,
        covers,
        last,
        layout,
        places,
        roll,
        trail,
    });

    // Below the one that arrives. The next one, if the user goes back.
    const leaving = flying ? steps.find(({ id }) => id === flying) : undefined;
    // Songs of one record in a row share a cover, so that its video goes on
    const coverOf = (step: TrailStep) => {
        let index = steps.indexOf(step);
        while (index > 0 && recordOf(steps[index - 1].song) === recordOf(step.song)) index--;
        return steps[index].id;
    };
    const currentCover = coverOf(current);
    const isFlying = !!leaving && coverOf(leaving) !== currentCover;
    const covered = uniqBy(
        [isFlying && leaving, current, next && coverOf(next) !== currentCover && next].filter(
            (step) => !!step,
        ),
        coverOf,
    );

    const sleeveSize = useDetailCoverSize(SLEEVE);
    const coverSize = useDetailCoverSize(SPOT_WIDTH);
    const glowUrl = useItemImageUrl({
        id: current.song.imageId,
        itemType: LibraryItem.SONG,
        serverId: current.song._serverId,
        // The one of the sleeves, which is there already
        size: sleeveSize,
    });
    const { background: glow } = useFastAverageColor({ src: glowUrl, srcLoaded: true });

    // Songs of one record in a row share a sleeve. The last of them that shows has it, unless it is
    // on the spot.
    const hasSleeve = (index: number) => {
        const isSame = (i: number) =>
            i >= 0 && i <= last && recordOf(steps[i].song) === recordOf(steps[index].song);
        if (layout?.spot) {
            let i = index;
            while (i !== at && isSame(i + Math.sign(at - i))) i += Math.sign(at - i);
            if (i === at || steps[index].id === flying) return false;
        }
        return !isSame(index + 1);
    };

    const play = useCallback(
        (step: TrailStep) => {
            if (step.id === current.id && isLoaded) {
                back();
                if (!isPlaying) mediaPlay();
                return;
            }
            follow();
            onPlay(step);
        },
        [back, current.id, follow, isLoaded, isPlaying, mediaPlay, onPlay],
    );

    return (
        <div className={styles.frame}>
            <div
                className={styles.trail}
                data-away={away}
                onWheel={({ ctrlKey, deltaMode, deltaY, target }) => {
                    // Over the artwork, too
                    if (ctrlKey || !roll.current || roll.current.contains(target as Node)) return;
                    land();
                    roll.current.scrollTop += deltaY * (deltaMode ? 32 : 1);
                }}
                ref={page}
                style={glow ? ({ ['--trail-glow' as string]: glow } as CSSProperties) : undefined}
            >
                <div className={styles.glow} />
                <div className={styles.side}>
                    <div className={styles.spot} ref={spot} />
                    <div className={styles.below}>
                        {!isPlaying && (
                            <button
                                className={walnut.primaryButton}
                                onClick={() => play(current)}
                                type="button"
                            >
                                <Icon fill="inherit" icon="mediaPlay" size={16} />
                                {t('player.play')}
                            </button>
                        )}
                        {away && (
                            <button className={styles.back} onClick={back} type="button">
                                <Icon icon={away === 'below' ? 'arrowUp' : 'arrowDown'} size={18} />
                                {t('page.trackTrail.back')}
                            </button>
                        )}
                    </div>
                </div>
                <div className={styles.area}>
                    {axis?.decades.map(({ x, year }) => (
                        <div aria-hidden className={styles.decade} key={year} style={{ left: x }}>
                            <span>{year}</span>
                        </div>
                    ))}
                    <div
                        aria-label={t('page.trackTrail.label')}
                        className={styles.roll}
                        onKeyDown={land}
                        onPointerDown={land}
                        onScroll={onScroll}
                        onWheel={land}
                        ref={roll}
                        role="region"
                        tabIndex={0}
                    >
                        {axis && layout && places && (
                            <div
                                className={styles.line}
                                style={{ height: `calc(100% + ${reached * ROW}px)` }}
                            >
                                {steps.slice(0, last + 1).map((step, index) => {
                                    // Its note is written first
                                    if (
                                        index < rows.first ||
                                        index > rows.last ||
                                        step.id === writing
                                    )
                                        return null;
                                    const following = index < last ? steps[index + 1] : undefined;
                                    return (
                                        <TrailRow
                                            axis={axis}
                                            hasHeart={
                                                view !== 'favorites' && step.song.userFavorite
                                            }
                                            hasLanded={step.id === landed}
                                            hasLine={!!following && following.link !== 'none'}
                                            hasSleeve={hasSleeve(index)}
                                            imageSize={sleeveSize}
                                            isCurrent={index === at}
                                            isLoaded={index === at && isLoaded}
                                            isNew={step.id === newStep}
                                            isNextNew={!!following && following.id === newStep}
                                            isWriting={!!following && following.id === writing}
                                            key={step.id}
                                            nextX={places[index + 1]}
                                            note={following && notes.get(following.id)}
                                            noteSize={layout.width < NARROW_WIDTH ? 23 : 30}
                                            onPlay={play}
                                            onWritten={onWritten}
                                            step={step}
                                            top={layout.rest + index * ROW}
                                            x={places[index]}
                                        />
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
                {layout?.spot &&
                    covered.map((step) => (
                        <div
                            aria-hidden
                            className={styles.cover}
                            data-next={(step !== current && step !== leaving) || undefined}
                            key={coverOf(step)}
                            ref={(element) => {
                                if (element) covers.current.set(step.id, element);
                                else covers.current.delete(step.id);
                            }}
                            style={{
                                height: layout.spot!.size,
                                left: layout.spot!.left,
                                top: layout.spot!.top,
                                width: layout.spot!.size,
                            }}
                        >
                            <div>
                                <div>
                                    <div className={styles.artwork} style={getPose(step.song)}>
                                        {[sleeveSize, coverSize].map((size, i) => (
                                            <ItemImage
                                                // Not while it is on the way there
                                                animatedImageId={
                                                    i === 1 &&
                                                    step === (isFlying ? leaving : current)
                                                        ? step.song.animatedImageId
                                                        : undefined
                                                }
                                                enableDebounce={false}
                                                enableViewport={false}
                                                explicitStatus={step.song.explicitStatus}
                                                // Another one would start the video over
                                                fetchPriority={
                                                    step === next && step !== leaving
                                                        ? 'low'
                                                        : 'high'
                                                }
                                                framed
                                                id={step.song.imageId}
                                                includeLoader={i === 0}
                                                itemType={LibraryItem.SONG}
                                                key={i}
                                                serverId={step.song._serverId}
                                                size={size}
                                                src={step.song.imageUrl}
                                            />
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
            </div>
        </div>
    );
};
