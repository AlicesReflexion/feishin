import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './piece-forms.module.css';

import { PenUnderline } from '/@/renderer/features/albums/components/track-underline';
import { measurePrint } from '/@/renderer/features/classical/utils/measure-print';
import { Form } from '/@/renderer/features/classical/utils/piece-kinds';
import { centerWords, fitWords } from '/@/renderer/features/classical/utils/room-layout';
import { hashName } from '/@/renderer/features/genres/utils/genre-look';

const FONT_SIZE = 16.5;
const PADDING = 8;
// "and 12 more" by hand
const MORE_WIDTH = 116;

interface PieceFormsProps {
    // Every form, in an order that stays
    all: Form[];
    chosen?: Form;
    // Nothing at all is chosen
    isEverything: boolean;
    lineHeight: number;
    // How many there are until all are asked for
    lines: number;
    // Those the person under the pointer wrote
    lit?: Set<string>;
    onChoose: (form: Form) => void;
    onEverything: () => void;
    // Those that would leave something, the most common ones first
    possible: Form[];
    width: number;
}

// The forms as words, as many as there is space for. They go to their places by themselves, so that
// one can be followed to where it is now.
export const PieceForms = memo((props: PieceFormsProps) => {
    const { all, chosen, isEverything, lineHeight, lines, lit, onChoose, onEverything } = props;
    const { possible, width } = props;
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);

    const { hiddenCount, lineCount, places } = useMemo(() => {
        const getWidth = (text: string) =>
            Math.ceil(measurePrint(text, FONT_SIZE, 400)) + PADDING * 2;
        const first = getWidth(t('page.classical.everything'));
        const fit = (forms: Form[]) =>
            fitWords(
                forms.map((form) => getWidth(t(`page.classical.forms.${form}`))),
                { first, lines, more: MORE_WIDTH, width },
            );
        // The chosen one is always there
        const isLate = !!chosen && possible.indexOf(chosen) >= fit(possible);
        const words = isLate ? [chosen, ...possible.filter((form) => form !== chosen)] : possible;
        const count = fit(words);
        const shown = isOpen ? words : words.slice(0, count);
        const widths = shown.map((form) => getWidth(t(`page.classical.forms.${form}`)));
        const hasMore = count < words.length;
        const centered = centerWords([first, ...widths, ...(hasMore ? [MORE_WIDTH] : [])], width);
        const ids = ['everything', ...shown, ...(hasMore ? ['more'] : [])];
        return {
            hiddenCount: words.length - count,
            lineCount: centered.at(-1)!.line + 1,
            places: new Map(
                ids.map((id, i) => [
                    id,
                    {
                        transform: `translate(${centered[i].x}px, ${centered[i].line * lineHeight}px)`,
                    },
                ]),
            ),
        };
    }, [chosen, isOpen, lineHeight, lines, possible, t, width]);

    const close = (then: () => void) => () => {
        setIsOpen(false);
        then();
    };

    return (
        <div
            className={styles.forms}
            data-dim={!!lit || undefined}
            data-open={(isOpen && hiddenCount > 0) || undefined}
        >
            <div
                className={styles.sheet}
                style={{ height: Math.max(lines, lineCount) * lineHeight + 10 }}
            />
            <div className={styles.words} style={{ width }}>
                <button
                    aria-pressed={isEverything}
                    className={styles.word}
                    data-lit
                    onClick={close(onEverything)}
                    style={places.get('everything')}
                    type="button"
                >
                    {t('page.classical.everything')}
                    {isEverything && <PenUnderline index={0} />}
                </button>
                {all.map((form) => (
                    <button
                        aria-pressed={form === chosen}
                        className={styles.word}
                        data-gone={!places.has(form) || undefined}
                        data-hover={`form:${form}`}
                        data-lit={lit?.has(form) || undefined}
                        key={form}
                        onClick={close(() => onChoose(form))}
                        style={places.get(form)}
                        type="button"
                    >
                        {t(`page.classical.forms.${form}`)}
                        {form === chosen && <PenUnderline index={hashName(form)} />}
                    </button>
                ))}
                {hiddenCount > 0 && (
                    <button
                        aria-expanded={isOpen}
                        className={styles.more}
                        onClick={() => setIsOpen(!isOpen)}
                        style={{ ...places.get('more'), width: MORE_WIDTH }}
                        type="button"
                    >
                        {isOpen
                            ? t('page.classical.fewer')
                            : t('page.classical.andMore', { count: hiddenCount })}
                    </button>
                )}
            </div>
        </div>
    );
});
