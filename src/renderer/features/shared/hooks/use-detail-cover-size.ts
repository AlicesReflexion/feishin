import { useMemo } from 'react';

import { useImageRes } from '/@/renderer/store';

const DEFAULT_HEADER_IMAGE_RES = 300;

// Width of the album / artist detail hero image in CSS pixels
const DETAIL_COVER_WIDTH = 342;

// Respect custom header settings (0 = native); bucket the default 300px to 100px DPR steps.
export const useDetailCoverSize = () => {
    const { header } = useImageRes();
    return useMemo(() => {
        if (header !== DEFAULT_HEADER_IMAGE_RES) return header;
        const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
        return Math.ceil((DETAIL_COVER_WIDTH * dpr) / 100) * 100;
    }, [header]);
};
