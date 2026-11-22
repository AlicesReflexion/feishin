// Minimal Windows SystemMediaTransportControls (SMTC) binding over raw WinRT COM vtables.
// Uses koffi (prebuilt FFI) so no native compiler toolchain is needed to build Feishin.
// Vtable slot indices come from the Windows SDK metadata (Windows.Media.winmd); every WinRT
// interface starts with IUnknown (0-2) + IInspectable (3-5).
import koffi, { type TypeObject } from 'koffi';
import { createHash } from 'node:crypto';

type Ptr = bigint;

const S_OK = 0;
const E_NOINTERFACE = 0x80004002 | 0;
const RPC_E_CHANGED_MODE = 0x80010106 | 0;

export enum SmtcButton {
    NEXT = 6,
    PAUSE = 1,
    PLAY = 0,
    PREVIOUS = 7,
    STOP = 2,
}

export enum SmtcStatus {
    CLOSED = 0,
    PAUSED = 4,
    PLAYING = 3,
    STOPPED = 2,
}

const IID = {
    IAgileObject: '94ea2b94-e9cc-49e0-c0ff-ee64ca8f5b90',
    IInspectable: 'af86e2e0-b12d-4c6a-9c5a-d7aa65101e90',
    IMusicDisplayProperties2: '00368462-97d3-44b9-b00f-008afcefaf18',
    IRandomAccessStream: '905a0fe1-bc53-11df-8c49-001e4fc686da',
    IRandomAccessStreamReferenceStatics: '857309dc-3fbf-4e7d-986f-ef3b1a07a964',
    ISystemMediaTransportControls: '99fa3ff4-1742-42a6-902e-087d41f965ec',
    ISystemMediaTransportControls2: 'ea98d2f6-7f3c-4af2-a586-72889808efb1',
    ISystemMediaTransportControlsInterop: 'ddb0472d-c911-4a1f-86d9-dc3d71a95f5a',
    ISystemMediaTransportControlsTimelineProperties: '5125316a-c3a2-475b-8507-93534dc88f15',
    IUnknown: '00000000-0000-0000-c000-000000000046',
};

// Parameterized interface IID (WinRT pinterface algorithm: UUIDv5 over the type signature).
const pinterfaceIid = (signature: string) => {
    const ns = Buffer.from('11f47ad57b7342c0abae878b1e16adee', 'hex');
    const h = createHash('sha1').update(ns).update(signature, 'utf8').digest();
    h[6] = (h[6] & 0x0f) | 0x50;
    h[8] = (h[8] & 0x3f) | 0x80;
    const x = h.subarray(0, 16).toString('hex');
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
};

const typedEventHandlerIid = (argsClass: string, argsIid: string) =>
    pinterfaceIid(
        `pinterface({9de1c534-6ae1-11e0-84e1-18a905bcc53f};` +
            `rc(Windows.Media.SystemMediaTransportControls;{${IID.ISystemMediaTransportControls}});` +
            `rc(${argsClass};{${argsIid}}))`,
    );

const BUTTON_PRESSED_HANDLER_IID = typedEventHandlerIid(
    'Windows.Media.SystemMediaTransportControlsButtonPressedEventArgs',
    'b7f47116-a56f-4dc8-9e11-92031f4a87c2',
);
const POSITION_CHANGE_HANDLER_IID = typedEventHandlerIid(
    'Windows.Media.PlaybackPositionChangeRequestedEventArgs',
    'b4493f88-eb28-4961-9c14-335e44f3e125',
);

const GUID = koffi.struct('SMTC_GUID', {
    Data1: 'uint32_t',
    Data2: 'uint16_t',
    Data3: 'uint16_t',
    Data4: koffi.array('uint8_t', 8),
});

const guid = (s: string) => {
    const h = s.replace(/-/g, '');
    return {
        Data1: parseInt(h.slice(0, 8), 16),
        Data2: parseInt(h.slice(8, 12), 16),
        Data3: parseInt(h.slice(12, 16), 16),
        Data4: Array.from(Buffer.from(h.slice(16), 'hex')),
    };
};

const guidToString = (g: { Data1: number; Data2: number; Data3: number; Data4: number[] }) => {
    const hex = (n: number, w: number) => n.toString(16).padStart(w, '0');
    const d4 = Buffer.from(g.Data4).toString('hex');
    return `${hex(g.Data1, 8)}-${hex(g.Data2, 4)}-${hex(g.Data3, 4)}-${d4.slice(0, 4)}-${d4.slice(4)}`;
};

const combase = koffi.load('combase.dll');
const RoInitialize = combase.func('int __stdcall RoInitialize(int initType)');
const RoGetActivationFactory = combase.func(
    'int __stdcall RoGetActivationFactory(void *classId, const SMTC_GUID *iid, _Out_ void **factory)',
);
const RoActivateInstance = combase.func(
    'int __stdcall RoActivateInstance(void *classId, _Out_ void **instance)',
);
const WindowsCreateString = combase.func(
    'int __stdcall WindowsCreateString(const char16_t *str, uint32_t length, _Out_ void **hstring)',
);
const WindowsDeleteString = combase.func('int __stdcall WindowsDeleteString(void *hstring)');

// In-memory IStream (copies the bytes) wrapped as a WinRT IRandomAccessStream.
const SHCreateMemStream = koffi
    .load('shlwapi.dll')
    .func('void * __stdcall SHCreateMemStream(const uint8_t *data, uint32_t size)');
const CreateRandomAccessStreamOverStream = koffi
    .load('shcore.dll')
    .func(
        'int __stdcall CreateRandomAccessStreamOverStream(void *stream, int options, const SMTC_GUID *iid, _Out_ void **out)',
    );

// Vtable method shapes. `self` is always the interface pointer.
const P = {
    addEvent: koffi.proto(
        'int __stdcall SmtcAddEvent(void *self, void *handler, _Out_ int64_t *token)',
    ),
    bool: koffi.proto('int __stdcall SmtcBool(void *self, bool value)'),
    i32: koffi.proto('int __stdcall SmtcI32(void *self, int32_t value)'),
    i64: koffi.proto('int __stdcall SmtcI64(void *self, int64_t value)'),
    inPtr: koffi.proto('int __stdcall SmtcInPtr(void *self, void *value)'),
    inPtrOutPtr: koffi.proto(
        'int __stdcall SmtcInPtrOutPtr(void *self, void *value, _Out_ void **out)',
    ),
    interopGetForWindow: koffi.proto(
        'int __stdcall SmtcGetForWindow(void *self, void *hwnd, const SMTC_GUID *iid, _Out_ void **out)',
    ),
    noArgs: koffi.proto('int __stdcall SmtcNoArgs(void *self)'),
    outI32: koffi.proto('int __stdcall SmtcOutI32(void *self, _Out_ int32_t *out)'),
    outI64: koffi.proto('int __stdcall SmtcOutI64(void *self, _Out_ int64_t *out)'),
    outPtr: koffi.proto('int __stdcall SmtcOutPtr(void *self, _Out_ void **out)'),
    queryInterface: koffi.proto(
        'int __stdcall SmtcQueryInterface(void *self, const SMTC_GUID *iid, _Out_ void **out)',
    ),
    release: koffi.proto('uint32_t __stdcall SmtcRelease(void *self)'),
    u32: koffi.proto('int __stdcall SmtcU32(void *self, uint32_t value)'),
};

// Callback shapes for the delegate objects we implement ourselves.
const CB = {
    invoke: koffi.proto('int __stdcall SmtcCbInvoke(void *self, void *sender, void *args)'),
    queryInterface: koffi.proto(
        'int __stdcall SmtcCbQueryInterface(void *self, void *iid, void *out)',
    ),
    refCount: koffi.proto('uint32_t __stdcall SmtcCbRefCount(void *self)'),
};

const vtableEntry = (self: Ptr, slot: number): Ptr => {
    const vtbl = koffi.decode(self, 'void *') as Ptr;
    return koffi.decode(vtbl, slot * koffi.sizeof('void *'), 'void *') as Ptr;
};

const check = (hr: number, what: string) => {
    if (hr < 0) {
        throw new Error(`${what} failed: 0x${(hr >>> 0).toString(16)}`);
    }
};

const call = (self: Ptr, slot: number, proto: TypeObject, ...args: unknown[]) =>
    koffi.call(vtableEntry(self, slot), proto, self, ...args) as number;

const callOutPtr = (self: Ptr, slot: number, what: string): Ptr => {
    const out: [null | Ptr] = [null];
    check(call(self, slot, P.outPtr, out), what);
    return out[0] as Ptr;
};

const release = (self: null | Ptr | undefined) => {
    if (self) {
        koffi.call(vtableEntry(self, 2), P.release, self);
    }
};

const queryInterface = (self: Ptr, iid: string, what: string): Ptr => {
    const out: [null | Ptr] = [null];
    check(koffi.call(vtableEntry(self, 0), P.queryInterface, self, guid(iid), out) as number, what);
    return out[0] as Ptr;
};

const withHString = <T>(value: string, fn: (hstring: Ptr) => T): T => {
    const out: [null | Ptr] = [null];
    check(WindowsCreateString(value, value.length, out), 'WindowsCreateString');
    try {
        return fn(out[0] as Ptr);
    } finally {
        if (out[0]) {
            WindowsDeleteString(out[0]);
        }
    }
};

const activationFactory = (className: string, iid: string): Ptr =>
    withHString(className, (hs) => {
        const out: [null | Ptr] = [null];
        check(RoGetActivationFactory(hs, guid(iid), out), `RoGetActivationFactory(${className})`);
        return out[0] as Ptr;
    });

const activateInstance = (className: string): Ptr =>
    withHString(className, (hs) => {
        const out: [null | Ptr] = [null];
        check(RoActivateInstance(hs, out), `RoActivateInstance(${className})`);
        return out[0] as Ptr;
    });

// A static, never-freed COM delegate (TypedEventHandler<SMTC, TArgs>). It only lives as long as
// the SMTC instance, which in practice is the app's lifetime. Declared agile so WinRT can invoke
// it from any thread; koffi relays those calls to the JS thread.
const createDelegate = (delegateIid: string, onInvoke: (args: Ptr) => void): Ptr => {
    const accepted = new Set([delegateIid, IID.IAgileObject, IID.IUnknown]);
    let refs = 1;

    const qi = koffi.register((self: Ptr, riid: Ptr, ppv: Ptr) => {
        const requested = guidToString(koffi.decode(riid, GUID) as any);
        if (accepted.has(requested)) {
            refs++;
            koffi.encode(ppv, 'void *', self);
            return S_OK;
        }
        koffi.encode(ppv, 'void *', null);
        return E_NOINTERFACE;
    }, koffi.pointer(CB.queryInterface));
    const addRef = koffi.register(() => ++refs, koffi.pointer(CB.refCount));
    const releaseRef = koffi.register(() => (refs > 1 ? --refs : refs), koffi.pointer(CB.refCount));
    const invoke = koffi.register((_self: Ptr, _sender: Ptr, args: Ptr) => {
        try {
            onInvoke(args);
        } catch {
            // Never let a JS error unwind into the WinRT event source.
        }
        return S_OK;
    }, koffi.pointer(CB.invoke));

    const vtbl = koffi.alloc('void *', 4) as unknown as Ptr;
    koffi.encode(vtbl, koffi.array('void *', 4), [qi, addRef, releaseRef, invoke]);
    const obj = koffi.alloc('void *', 1) as unknown as Ptr;
    koffi.encode(obj, 'void *', vtbl);
    return obj;
};

export type SmtcHandlers = {
    onButton: (button: SmtcButton) => void;
    onSeek: (positionSeconds: number) => void;
};

export type SmtcMetadata = {
    album?: string;
    albumArtist?: string;
    artist?: string;
    thumbnail?: Buffer;
    title?: string;
    trackNumber?: number;
};

const TICKS_PER_SECOND = 10_000_000;
const toTicks = (seconds: number) => BigInt(Math.max(0, Math.round(seconds * TICKS_PER_SECOND)));

export const createSmtc = (hwnd: Buffer, handlers: SmtcHandlers) => {
    // Electron's main thread is already an STA; RPC_E_CHANGED_MODE just means "already initialized".
    const init = RoInitialize(1);
    if (init < 0 && init !== RPC_E_CHANGED_MODE) {
        check(init, 'RoInitialize');
    }

    const interop = activationFactory(
        'Windows.Media.SystemMediaTransportControls',
        IID.ISystemMediaTransportControlsInterop,
    );
    const smtcOut: [null | Ptr] = [null];
    try {
        const hwndPtr = hwnd.length >= 8 ? hwnd.readBigUInt64LE(0) : BigInt(hwnd.readUInt32LE(0));
        check(
            call(
                interop,
                6,
                P.interopGetForWindow,
                hwndPtr,
                guid(IID.ISystemMediaTransportControls),
                smtcOut,
            ),
            'GetForWindow',
        );
    } finally {
        release(interop);
    }

    const smtc = smtcOut[0] as Ptr;
    const smtc2 = queryInterface(smtc, IID.ISystemMediaTransportControls2, 'QI(SMTC2)');
    const updater = callOutPtr(smtc, 8, 'get_DisplayUpdater');
    const streamRefStatics = activationFactory(
        'Windows.Storage.Streams.RandomAccessStreamReference',
        IID.IRandomAccessStreamReferenceStatics,
    );

    const setBool = (slot: number, value: boolean, what: string) =>
        check(call(smtc, slot, P.bool, value), what);

    setBool(11, true, 'put_IsEnabled');
    setBool(13, true, 'put_IsPlayEnabled');
    setBool(15, true, 'put_IsStopEnabled');
    setBool(17, true, 'put_IsPauseEnabled');
    setBool(25, true, 'put_IsPreviousEnabled');
    setBool(27, true, 'put_IsNextEnabled');

    const buttonHandler = createDelegate(BUTTON_PRESSED_HANDLER_IID, (args) => {
        const out: [number] = [0];
        check(call(args, 6, P.outI32, out), 'get_Button');
        handlers.onButton(out[0] as SmtcButton);
    });
    const positionHandler = createDelegate(POSITION_CHANGE_HANDLER_IID, (args) => {
        const out: [bigint] = [0n];
        check(call(args, 6, P.outI64, out), 'get_RequestedPlaybackPosition');
        handlers.onSeek(Number(out[0]) / TICKS_PER_SECOND);
    });

    const token: [bigint] = [0n];
    check(call(smtc, 32, P.addEvent, buttonHandler, token), 'add_ButtonPressed');
    check(
        call(smtc2, 13, P.addEvent, positionHandler, token),
        'add_PlaybackPositionChangeRequested',
    );

    const setHString = (self: Ptr, slot: number, value: string | undefined, what: string) =>
        withHString(value ?? '', (hs) => check(call(self, slot, P.inPtr, hs), what));

    // Served from memory: with CreateFromUri, Windows downloads the image every time the
    // flyout opens, which shows up as a visible delay.
    const createThumbnail = (image: Buffer): Ptr => {
        const memStream = SHCreateMemStream(image, image.length) as null | Ptr;
        if (!memStream) {
            throw new Error('SHCreateMemStream failed');
        }
        try {
            const stream: [null | Ptr] = [null];
            check(
                CreateRandomAccessStreamOverStream(
                    memStream,
                    0 /* BSOS_DEFAULT */,
                    guid(IID.IRandomAccessStream),
                    stream,
                ),
                'CreateRandomAccessStreamOverStream',
            );
            try {
                const out: [null | Ptr] = [null];
                check(call(streamRefStatics, 8, P.inPtrOutPtr, stream[0], out), 'CreateFromStream');
                return out[0] as Ptr;
            } finally {
                release(stream[0]);
            }
        } finally {
            release(memStream);
        }
    };

    const putThumbnail = (image: Buffer) => {
        const thumbnail = createThumbnail(image);
        try {
            check(call(updater, 11, P.inPtr, thumbnail), 'put_Thumbnail');
        } finally {
            release(thumbnail);
        }
    };

    return {
        clear: () => {
            check(call(updater, 16, P.noArgs), 'ClearAll');
            check(call(updater, 17, P.noArgs), 'Update');
        },

        setEnabled: (enabled: boolean) => setBool(11, enabled, 'put_IsEnabled'),

        setMetadata: (metadata: SmtcMetadata) => {
            check(call(updater, 16, P.noArgs), 'ClearAll');
            check(call(updater, 7, P.i32, 1 /* MediaPlaybackType.Music */), 'put_Type');

            const music = callOutPtr(updater, 12, 'get_MusicProperties');
            try {
                setHString(music, 7, metadata.title, 'put_Title');
                setHString(music, 9, metadata.albumArtist, 'put_AlbumArtist');
                setHString(music, 11, metadata.artist, 'put_Artist');

                const music2 = queryInterface(music, IID.IMusicDisplayProperties2, 'QI(Music2)');
                try {
                    setHString(music2, 7, metadata.album, 'put_AlbumTitle');
                    check(call(music2, 9, P.u32, metadata.trackNumber || 0), 'put_TrackNumber');
                } finally {
                    release(music2);
                }
            } finally {
                release(music);
            }

            if (metadata.thumbnail) {
                putThumbnail(metadata.thumbnail);
            }

            check(call(updater, 17, P.noArgs), 'Update');
        },

        setStatus: (status: SmtcStatus) => {
            check(call(smtc, 7, P.i32, status), 'put_PlaybackStatus');
        },

        // For artwork that arrives after setMetadata (which clears the thumbnail).
        setThumbnail: (image: Buffer) => {
            putThumbnail(image);
            check(call(updater, 17, P.noArgs), 'Update');
        },

        setTimeline: (positionSeconds: number, durationSeconds: number) => {
            const timeline = activateInstance(
                'Windows.Media.SystemMediaTransportControlsTimelineProperties',
            );
            try {
                const props = queryInterface(
                    timeline,
                    IID.ISystemMediaTransportControlsTimelineProperties,
                    'QI(Timeline)',
                );
                try {
                    const end = toTicks(durationSeconds);
                    check(call(props, 7, P.i64, 0n), 'put_StartTime');
                    check(call(props, 9, P.i64, end), 'put_EndTime');
                    check(call(props, 11, P.i64, 0n), 'put_MinSeekTime');
                    check(call(props, 13, P.i64, end), 'put_MaxSeekTime');
                    check(call(props, 15, P.i64, toTicks(positionSeconds)), 'put_Position');
                    check(call(smtc2, 12, P.inPtr, props), 'UpdateTimelineProperties');
                } finally {
                    release(props);
                }
            } finally {
                release(timeline);
            }
        },
    };
};

export type Smtc = ReturnType<typeof createSmtc>;
