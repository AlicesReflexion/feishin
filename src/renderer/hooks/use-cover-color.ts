import { useQuery } from '@tanstack/react-query';
import { FastAverageColor, FastAverageColorIgnoredColor } from 'fast-average-color';

// Black borders and white backgrounds say little about a cover
const ignoredColor: FastAverageColorIgnoredColor = [
    [255, 255, 255, 255, 25],
    [0, 0, 0, 255, 30],
];

const readCoverColor = async (src: string) => {
    const sampler = new FastAverageColor();
    try {
        const { hex, value } = await sampler.getColorAsync(src, {
            algorithm: 'dominant',
            ignoredColor,
            silent: true,
        });
        // Transparent when every pixel was ignored
        return value[3] ? hex : null;
    } finally {
        sampler.destroy();
    }
};

/** The main color of a cover, or undefined until it is known and when there is none */
export const useCoverColor = (src: null | string | undefined, enabled = true) => {
    const { data } = useQuery({
        enabled: enabled && !!src,
        // The server can be on this computer or the local network
        networkMode: 'always',
        queryFn: () => readCoverColor(src!),
        queryKey: ['cover-color', src],
        // Tried again when it is needed the next time
        retry: false,
        staleTime: Infinity,
    });

    return data ?? undefined;
};
