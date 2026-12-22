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
    clip.src = URL.createObjectURL(new Blob([createClip()], { type: 'video/webm' }));
    document.body.append(clip);
    return clip;
}

function createClip() {
    const blocks: number[] = [];
    const clusters: Uint8Array[] = [];
    for (let start = 0; start < DURATION_MS; start += CLUSTER_MS) {
        blocks.length = 0;
        for (let time = 0; time < CLUSTER_MS; time += FRAME_MS) {
            const key = !start && !time;
            const frame = key ? KEY_FRAME : [SHOW_FRAME_AGAIN];
            // SimpleBlock: track 1, time within the cluster, key frame flag
            blocks.push(0xa3, 0x80 | (frame.length + 4), 0x81, time >> 8, time & 255);
            blocks.push(key ? 0x80 : 0, ...frame);
        }
        clusters.push(element(0x1f43b675, element(0xe7, uint(start)), Uint8Array.from(blocks)));
    }
    return join(
        element(0x1a45dfa3, element(0x4282, text('webm'))),
        element(
            0x18538067,
            element(
                0x1549a966,
                element(0x2ad7b1, uint(1_000_000)),
                element(0x4489, new Uint8Array(new Float32Array([DURATION_MS]).buffer).reverse()),
            ),
            element(
                0x1654ae6b,
                element(
                    0xae,
                    element(0xd7, uint(1)),
                    element(0x73c5, uint(1)),
                    element(0x83, uint(1)),
                    element(0x86, text('V_VP9')),
                    element(0xe0, element(0xb0, uint(16)), element(0xba, uint(16))),
                ),
            ),
            ...clusters,
        ),
    );
}

// Matroska element: ID, four-byte size, content
function element(id: number, ...content: Uint8Array[]) {
    const body = join(...content);
    const bytes = uint(id);
    const size = uint(body.length + 0x10000000);
    return join(bytes, size, body);
}

function join(...parts: Uint8Array[]) {
    const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let at = 0;
    for (const part of parts) {
        out.set(part, at);
        at += part.length;
    }
    return out;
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
