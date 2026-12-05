// Pinned before any module loads: infrastructure/api/api-url.ts reads this at import time.
// A fake host guarantees no test can ever reach a real API.
process.env.NEXT_PUBLIC_API_URL = 'http://api.test';

// The jsdom *unit* project has no fetch(); RTK Query's fetchBaseQuery warns about that at import time ("`fetch` is not available").
// Unit tests never touch the network, so a stub that fails loudly if it is ever called silences the warning without hiding bugs.
// (The integration/api projects run on Node's real fetch, served by MSW — this is skipped there.)
import * as nodeWebStreams from 'node:stream/web';
import { BroadcastChannel as NodeBroadcastChannel } from 'node:worker_threads';

// msw 2 (core/sse.ts, ws) needs the WHATWG stream classes and BroadcastChannel at import time. jsdom does not provide them and
// jest-fixed-jsdom only forwards some. Node has all of them, so copy over whatever is missing (never overrides an existing one).
const missingGlobals: Record<string, unknown> = {
  ReadableStream: nodeWebStreams.ReadableStream,
  WritableStream: nodeWebStreams.WritableStream,
  TransformStream: nodeWebStreams.TransformStream,
  TextEncoderStream: nodeWebStreams.TextEncoderStream,
  TextDecoderStream: nodeWebStreams.TextDecoderStream,
  BroadcastChannel: NodeBroadcastChannel,
};
for (const [name, impl] of Object.entries(missingGlobals)) {
  if (typeof (globalThis as Record<string, unknown>)[name] === 'undefined') (globalThis as Record<string, unknown>)[name] = impl;
}

if (typeof globalThis.fetch === 'undefined') {
  globalThis.fetch = (() => Promise.reject(new Error('fetch() was called in a unit test — use an *.integration.test.ts(x) with MSW instead.'))) as typeof fetch;
}
