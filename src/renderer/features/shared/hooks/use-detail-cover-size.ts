import { useMemo } from 'react';

import { useImageRes } from '/@/renderer/store';

const DEFAULT_HEADER_IMAGE_RES = 300;

// Respect custom header settings (0 = native); bucket the default 300px to 100px DPR steps.
// `width` is the widest the hero image is drawn, in CSS pixels.
export const useDetailCoverSize = (width: number) => {
    const { header } = useImageRes();
    return useMemo(() => {
        if (header !== DEFAULT_HEADER_IMAGE_RES) return header;
        const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
        return Math.ceil((width * dpr) / 100) * 100;
    }, [header, width]);
};
