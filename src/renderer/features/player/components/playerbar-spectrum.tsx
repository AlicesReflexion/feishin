import isElectron from 'is-electron';
import { useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';

import styles from './playerbar-spectrum.module.css';

import { useIsRadioActive } from '/@/renderer/features/radio/hooks/use-radio-player';
import { useAppFocus } from '/@/renderer/hooks/use-app-focus';
import { usePlaybackType, usePlayerStatus, useSettingsStore } from '/@/renderer/store';
import { PlayerStatus, PlayerType } from '/@/shared/types/types';

const width = 1024;
const height = 72;
const interval = 1000 / 36;
const threshold = 0.01;
// Narrow bass at the center, with increasingly broad, overlapping shoulders.
const bandCount = 64;
const offsets = Array.from({ length: bandCount }, (_, i) => {
    const t = i / (bandCount - 1);
    return Math.round(((width / 2 - 1) * (t + t * t)) / 2);
});
const radii = offsets.map((offset, i) => {
    const spacing = i === bandCount - 1 ? offset - offsets[i - 1] : offsets[i + 1] - offset;
    return 1.5 * spacing;
});

export function PlayerbarSpectrum({ hidden }: { hidden: boolean }) {
    const enabled = useSettingsStore((s) => s.general.playerbarSpectrum);
    const playback = usePlaybackType();
    const reducedMotion = useReducedMotion();
    const radio = useIsRadioActive();
    if (
        !enabled ||
        !isElectron() ||
        !window.api?.utils?.isWindows() ||
        !window.api.visualizer ||
        playback !== PlayerType.LOCAL ||
        reducedMotion ||
        radio
    ) {
        return null;
    }
    return <ActiveSpectrum hidden={hidden} />;
}

function ActiveSpectrum({ hidden }: { hidden: boolean }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const focused = useAppFocus();
    const playing = usePlayerStatus() === PlayerStatus.PLAYING && !hidden;

    useEffect(() => {
        window.api.visualizer.setSpectrumVisible(true, playing);
    }, [playing]);
    useEffect(() => () => window.api.visualizer.setSpectrumVisible(false, false), []);

    useEffect(() => {
        if (focused && playing && canvas.current) return animate(canvas.current);
        return undefined;
    }, [focused, playing]);

    return focused && playing ? (
        <canvas
            aria-hidden="true"
            className={styles.spectrum}
            height={height}
            ref={canvas}
            width={width}
        />
    ) : null;
}

function animate(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const levels = new Float32Array(offsets.length);
    const targets = new Float32Array(offsets.length);
    let frame = 0;
    let lastInput = 0;
    let lastDraw = 0;
    let nextDraw = 0;
    let glow: CanvasGradient;
    let lastColor: string | undefined;

    const updateColor = () => {
        const color = getComputedStyle(canvas).color;
        if (color === lastColor) return;
        lastColor = color;
        glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        glow.addColorStop(0, color);
        const transparent = `rgb(from ${color} r g b / 0)`;
        glow.addColorStop(1, CSS.supports('color', transparent) ? transparent : 'transparent');
    };

    updateColor();
    const observer = new MutationObserver(updateColor);
    observer.observe(document.documentElement, {
        attributeFilter: ['style', 'class', 'data-theme', 'data-mantine-color-scheme'],
        attributes: true,
    });

    const draw = (now: number) => {
        if (now + 0.5 < nextDraw) {
            frame = requestAnimationFrame(draw);
            return;
        }
        nextDraw = now - nextDraw > interval ? now + interval : nextDraw + interval;
        const elapsed = Math.min(100, now - lastDraw);
        lastDraw = now;
        if (now - lastInput > 180) targets.fill(0);

        ctx.resetTransform();
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = glow;
        let moving = false;
        for (let i = 0; i < levels.length; i++) {
            const delta = targets[i] - levels[i];
            levels[i] += delta * (1 - Math.exp(-elapsed / (delta > 0 ? 60 : 280)));
            const level = levels[i];
            if (level < threshold && targets[i] < threshold) {
                levels[i] = 0;
                continue;
            }
            moving = true;
            const rise = height * level * (i === 0 ? 0.6 : 0.408);
            ctx.globalAlpha = Math.min(1, level * 1.5);
            ctx.setTransform(radii[i], 0, 0, rise, width / 2 + offsets[i], height);
            ctx.fillRect(-1, -1, 2, 1);
            if (i > 0) {
                ctx.setTransform(radii[i], 0, 0, rise, width / 2 - offsets[i], height);
                ctx.fillRect(-1, -1, 2, 1);
            }
        }
        frame = moving ? requestAnimationFrame(draw) : 0;
    };

    const stop = window.api.visualizer.onSpectrum((db) => {
        lastInput = performance.now();
        for (let i = 0; i < targets.length; i++) {
            targets[i] = Math.min(1, Math.max(0, (db[i] + 65) / 55));
        }
        if (!frame && targets.some((value) => value >= threshold)) {
            lastDraw = lastInput - interval;
            nextDraw = lastInput;
            frame = requestAnimationFrame(draw);
        }
    });
    return () => {
        stop();
        observer.disconnect();
        cancelAnimationFrame(frame);
    };
}
