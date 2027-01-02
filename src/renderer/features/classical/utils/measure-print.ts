let canvas: CanvasRenderingContext2D | null = null;
let family = '';
const widths = new Map<string, number>();

const getFont = (weight: number, size: number) => {
    family ||= getComputedStyle(document.documentElement).getPropertyValue('--theme-font-print');
    return `${weight} ${size}px ${family}`;
};

// How wide a text is in the font for titles and names, once that is there
export const measurePrint = (text: string, fontSize: number, weight = 500) => {
    const key = `${weight} ${text}`;
    let width = widths.get(key);
    if (width === undefined) {
        canvas ??= document.createElement('canvas').getContext('2d')!;
        canvas.font = getFont(weight, 100);
        width = canvas.measureText(text).width / 100;
        widths.set(key, width);
    }
    return width * fontSize;
};

export const loadPrint = (text: string) =>
    Promise.all([400, 500].map((weight) => document.fonts.load(getFont(weight, 16), text)));
