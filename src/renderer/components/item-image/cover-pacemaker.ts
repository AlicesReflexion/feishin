import isElectron from 'is-electron';

// Desktop Chromium halves the refresh rate of the whole window while two or more videos play, on
// the assumption that it is showing a video call. There is no setting to turn that off:
// VideoConferenceMatcher, components/viz/service/display/frame_interval_matchers.cc.
//
// The rule goes by the fastest video it can see, so an invisible one at 250 fps lifts it. A clip
// like that costs next to nothing: after a single key frame, every frame is the one-byte VP9
// instruction to show that frame again.
const FRAME_MS = 4;
const CLUSTER_MS = 30_000;
const DURATION_MS = 10 * 60_000;
// Time for the rule to notice, measured with scripts/bench-flight
const SETTLE_MS = 300;
// Never hold covers back for longer than this if the clip cannot play
const GIVE_UP_MS = 1500;
const LINGER_MS = 5000;
// The clip can be ready sooner than expected, so covers ask again this often
const RETRY_MS = 100;

// A black 16x16 frame
const KEY_FRAME =
    '824983424000f000f61038241c18c40000204000229bfffea783fc91dec7ea10a6b05228bed8040f17f3655d2642ee07f2550000'
        .match(/../g)!
        .map((byte) => parseInt(byte, 16));
const SHOW_FRAME_AGAIN = 0x88;

const isWindows = isElectron() && window.api.utils.isWindows();

let video: HTMLVideoElement | undefined;
let wanted = false;
let readyAt = Infinity;
let stopTimer: number | undefined;

// Lifts the limit while covers play. Safe to call on every change.
export function setPacemaker(on: boolean) {
    // Only measured on Windows, and only the desktop app is sure to play the clip.
    // Its window never counts as hidden (backgroundThrottling is off), so neither does the clip.
    if (!isWindows) return;
    window.clearTimeout(stopTimer);
    if (on === wanted) return;
    if (on) {
        wanted = true;
        update();
    } else {
        // Moving between pages stops every cover for a moment
        stopTimer = window.setTimeout(() => {
            wanted = false;
            update();
        }, LINGER_MS);
    }
}

// How long to wait before asking again whether a second video may play. Zero means go ahead.
export const pacemakerDelay = () =>
    wanted ? Math.min(RETRY_MS, Math.max(0, readyAt - Date.now())) : 0;

function create() {
    const clip = document.createElement('video');
    clip.setAttribute('aria-hidden', 'true');
    clip.disablePictureInPicture = true;
    clip.disableRemotePlayback = true;
    clip.loop = true;
    clip.muted = true;
    // Only a video that is drawn counts, so it is faint instead of hidden and nothing covers it
    clip.style.cssText =
        'position:fixed;bottom:0;left:0;z-index:2147483647;width:1px;height:1px;opacity:0.01;pointer-events:none';
    clip.addEventListener('playing', () => {
        readyAt = Math.min(readyAt, Date.now() + SETTLE_MS);
    });
    clip.src = URL.createObjectURL(createClip());
    document.body.append(clip);
    return clip;
}

function createClip() {
    const count = CLUSTER_MS / FRAME_MS;
    // Times count from the start of a cluster, so every cluster can hold the same frames
    const frames = new Uint8Array(count * 7);
    for (let i = 0; i < count; i++) {
        const time = i * FRAME_MS;
        frames.set(blockHeader(1, time, 0), i * 7);
        frames[i * 7 + 6] = SHOW_FRAME_AGAIN;
    }
    const first = [Uint8Array.from([...blockHeader(KEY_FRAME.length, 0, 0x80), ...KEY_FRAME])];
    first.push(frames.subarray(7));

    const clusters: Uint8Array<ArrayBuffer>[] = [];
    for (let start = 0; start < DURATION_MS; start += CLUSTER_MS) {
        clusters.push(
            ...element(0x1f43b675, ...element(0xe7, uint(start)), ...(start ? [frames] : first)),
        );
    }
    return new Blob(
        [
            ...element(0x1a45dfa3, ...element(0x4282, text('webm'))),
            ...element(
                0x18538067,
                ...element(
                    0x1549a966,
                    ...element(0x2ad7b1, uint(1_000_000)),
                    ...element(
                        0x4489,
                        new Uint8Array(new Float32Array([DURATION_MS]).buffer).reverse(),
                    ),
                ),
                ...element(
                    0x1654ae6b,
                    ...element(
                        0xae,
                        ...element(0xd7, uint(1)),
                        ...element(0x73c5, uint(1)),
                        ...element(0x83, uint(1)),
                        ...element(0x86, text('V_VP9')),
                        ...element(0xe0, ...element(0xb0, uint(16)), ...element(0xba, uint(16))),
                    ),
                ),
                ...clusters,
            ),
        ],
        { type: 'video/webm' },
    );
}

// Matroska SimpleBlock: size, track 1, time within the cluster, flags
const blockHeader = (length: number, time: number, flags: number) => [
    0xa3,
    0x80 | (length + 4),
    0x81,
    time >> 8,
    time & 255,
    flags,
];

// Matroska element: ID, four-byte size, content. Kept in parts so that nothing large is copied.
function element(id: number, ...content: Uint8Array<ArrayBuffer>[]) {
    const size = content.reduce((total, part) => total + part.length, 0);
    return [uint(id), uint(size + 0x10000000), ...content];
}

const text = (value: string) => new TextEncoder().encode(value);

function uint(value: number) {
    const bytes: number[] = [];
    do {
        bytes.unshift(value & 255);
        value = Math.floor(value / 256);
    } while (value);
    return Uint8Array.from(bytes);
}

function update() {
    if (wanted) {
        video ??= create();
        readyAt = Date.now() + GIVE_UP_MS;
        // Restarting is the one moment it falls behind, so begin with the whole clip ahead
        if (video.currentTime > DURATION_MS / 2000) video.currentTime = 0;
        // Without it covers still play, only at half the refresh rate
        void video.play().catch(() => undefined);
    } else {
        video?.pause();
        readyAt = Infinity;
    }
}
