import { PEN_FONT } from '/@/renderer/features/shared/components/handwriting/pen';

export interface NoteLayout {
    height: number;
    letters: NoteLetter[];
    // Of the font
    size: number;
    text: string;
    width: number;
}

interface NoteLetter {
    character: string;
    // Of the note if there is none
    color?: string;
    isEndOfWord: boolean;
    // Of the letter itself, in thousandths of an em
    width: number;
    x: number;
    y: number;
}

const LINE_HEIGHT = 1.18;
// A line that is only a bit too long gets smaller instead of a second one
const MIN_SCALE = 0.74;

let canvas: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
const measure = (character: string) => {
    const known = widths.get(character);
    if (known !== undefined) return known;
    canvas ??= document.createElement('canvas').getContext('2d')!;
    canvas.font = `1000px ${PEN_FONT}`;
    const { width } = canvas.measureText(character);
    widths.set(character, width);
    return width;
};

const layLines = (text: string, size: number, maxWidth: number): NoteLayout => {
    const letters: NoteLetter[] = [];
    let [x, line, width] = [0, 0, 0];
    // The font has no curly quotes or other dashes
    const plain = text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐−–]/g, '-');
    for (const word of plain.split(/\s+/)) {
        const wordWidth = [...word].reduce((sum, letter) => sum + measure(letter), 0);
        const space = x ? measure(' ') * (size / 1000) : 0;
        if (x && x + space + wordWidth * (size / 1000) > maxWidth) {
            x = 0;
            line++;
        } else {
            x += space;
        }
        for (const character of word) {
            letters.push({
                character,
                isEndOfWord: false,
                width: measure(character),
                x,
                y: (line * LINE_HEIGHT + 0.9) * size,
            });
            x += (measure(character) * size) / 1000;
        }
        if (letters.length) letters[letters.length - 1].isEndOfWord = true;
        width = Math.max(width, x);
    }
    return {
        height: Math.ceil((line * LINE_HEIGHT + 1.24) * size),
        letters,
        size,
        text,
        width: Math.ceil(width + size * 0.04),
    };
};

// In one line if there is room for it, otherwise in lines of about the same length
export const layoutNote = (text: string, size: number, maxWidth: number): NoteLayout => {
    const one = layLines(text, size, Infinity);
    if (one.width <= maxWidth) return one;
    if (one.width * MIN_SCALE < maxWidth) {
        return layLines(text, ((size * maxWidth) / one.width) * 0.99, Infinity);
    }
    const lines = Math.ceil(one.width / maxWidth);
    for (let width = (one.width / lines) * 1.02; width < maxWidth; width *= 1.06) {
        const note = layLines(text, size, width);
        if (note.width <= maxWidth && note.height <= one.height + (lines - 1) * size * 1.2) {
            return note;
        }
    }
    const note = layLines(text, size, maxWidth);
    // A word can be too long by itself
    const scale = Math.min(1, (maxWidth / note.width) * 0.99);
    return scale < 1 ? layLines(text, size * scale, maxWidth) : note;
};

// Where the letters of an element are that is on screen already. They can have several colors, and the element
// can be turned.
export const measureNote = (element: HTMLElement): NoteLayout => {
    const { color, fontSize, rotate } = getComputedStyle(element);
    const [size, angle] = [parseFloat(fontSize), -((parseFloat(rotate) || 0) * Math.PI) / 180];
    const { offsetHeight: height, offsetWidth: width, textContent: text } = element;
    // The middle of a box is the same point whether the box is turned or not
    const middleOf = (box: DOMRect) => [box.x + box.width / 2, box.y + box.height / 2];
    const [centerX, centerY] = middleOf(element.getBoundingClientRect());

    canvas ??= document.createElement('canvas').getContext('2d')!;
    canvas.font = `1000px ${PEN_FONT}`;
    const { fontBoundingBoxAscent, fontBoundingBoxDescent } = canvas.measureText('x');
    const baseline = ((fontBoundingBoxAscent - fontBoundingBoxDescent) / 2000) * size;

    const letters: NoteLetter[] = [];
    const range = document.createRange();
    const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
        const node = nodes.currentNode as Text;
        const own = getComputedStyle(node.parentElement!).color;
        let at = 0;
        for (const character of node.data) {
            range.setStart(node, at);
            at += character.length;
            range.setEnd(node, at);
            const box = range.getBoundingClientRect();
            if (!character.trim()) {
                if (letters.length) letters[letters.length - 1].isEndOfWord = true;
                continue;
            }
            if (!box.width) continue;
            const [x, y] = middleOf(box);
            const [fromX, fromY] = [x - centerX, y - centerY];
            const letterWidth = measure(character);
            letters.push({
                character,
                color: own === color ? undefined : own,
                isEndOfWord: false,
                width: letterWidth,
                x:
                    width / 2 +
                    fromX * Math.cos(angle) -
                    fromY * Math.sin(angle) -
                    (letterWidth * size) / 2000,
                y: height / 2 + fromX * Math.sin(angle) + fromY * Math.cos(angle) + baseline,
            });
        }
    }
    if (letters.length) letters[letters.length - 1].isEndOfWord = true;
    return { height, letters, size, text, width };
};
