import { imageQueue } from '/@/shared/components/image/image-queue';

// Calls back once the pointer has rested on something for `ms`. Tiles that a scroll moves under
// it do not count, so nothing is asked of the server for them. Returns a function that calls it off.
export function whenStill(ms: number, callback: () => void) {
    let timer: number;
    const wait = () => {
        timer = window.setTimeout(() => (imageQueue.isScrolling() ? wait() : callback()), ms);
    };
    wait();
    return () => window.clearTimeout(timer);
}
