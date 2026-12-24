import { createImageQueue, type LoadImage } from './create-image-queue';

// The image has an element of its own, which goes on loading if the one on the page is removed. The
// one on the page joins it, as both have the same URL.
const loadImage: LoadImage = (url, done) => {
    const image = new Image();
    image.onload = () => done(true);
    image.onerror = () => done(false);
    image.src = url;
};

export const imageQueue = createImageQueue(loadImage);

window.addEventListener('scroll', imageQueue.onScroll, { capture: true, passive: true });
