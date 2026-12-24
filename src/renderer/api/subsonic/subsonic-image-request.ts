import { getServerUrl } from '/@/renderer/utils/normalize-server-url';
import { ImageArgs, ImageRequest, ReplaceApiClientProps } from '/@/shared/types/domain-types';

// Share a cached URL only between near-identical small tiers (e.g. 80 and 96 -> 100, 200 -> 300).
// Larger sizes and full-res (0/undefined) are passed through unchanged.
export const getCoverTier = (size?: number) =>
    size && size > 0 ? (size <= 100 ? 100 : size <= 300 ? 300 : size) : size;

export const getSubsonicImageRequest = ({
    apiClientProps: { server },
    baseUrl,
    query,
}: ReplaceApiClientProps<ImageArgs>): ImageRequest | null => {
    const { id, size } = query;
    const imageSize = getCoverTier(size);
    const url = baseUrl || getServerUrl(server);

    if (!url || !server?.credential) {
        return null;
    }

    if (query.animated) {
        if (!id.trim()) return null;

        return {
            cacheKey: ['subsonic-video', server.id, baseUrl || '', id].join(':'),
            url: `${url}/rest/getAnimatedCoverArt.view?id=${encodeURIComponent(id)}&${server.credential}&v=1.13.0&c=Feishin`,
        };
    }

    // Check for default placeholder image ID
    if (id.match('2a96cbd8b46e442fc41c2b86b821562f')) {
        return null;
    }

    return {
        cacheKey: ['subsonic', server.id, baseUrl || '', id, imageSize || ''].join(':'),
        url:
            `${url}/rest/getCoverArt.view` +
            `?id=${id}` +
            `&${server.credential}` +
            '&v=1.13.0' +
            '&c=Feishin' +
            (imageSize ? `&size=${imageSize}` : ''),
    };
};
