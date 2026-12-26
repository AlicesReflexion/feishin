import { useMemo } from 'react';

import { useImageRes, useSettingsStore } from '/@/renderer/store';

const DEFAULT_HEADER_IMAGE_RES = 300;

// Widest the cover on the album page is drawn; matches the grid in its stylesheet
export const DETAIL_COVER_WIDTH = 440;

// And the portrait on the artist page
export const PORTRAIT_WIDTH = 178;

// Respect custom header settings (0 = native); bucket the default 300px to 100px DPR steps.
// `width` is the widest the hero image is drawn, in CSS pixels.
export const getDetailCoverSize = (
    width: number,
    header = useSettingsStore.getState().general.imageRes.header,
) => {
    if (header !== DEFAULT_HEADER_IMAGE_RES) return header;
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
    return Math.ceil((width * dpr) / 100) * 100;
};

export const useDetailCoverSize = (width: number) => {
    const { header } = useImageRes();
    return useMemo(() => getDetailCoverSize(width, header), [header, width]);
};
