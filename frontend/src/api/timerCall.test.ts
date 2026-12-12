import type { QueryFunctionContext } from "@tanstack/react-query";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { TIMER_CALL, timerCall } from "./trace";

// A TIMER'S CALL IS THE ROOT OF ITS OWN TRACE (the-browser-records-and-exports-its-own-spans, point 1's follow-up):
// a polled read — `refetchInterval`, the bell's unread count, the settlement import's progress — marks its REFRESH as a
// timer's call; its first read is the page's own ask and stays in the visit. Driven through TanStack's own observer and
// its own interval, on fake timers. `npm run test:unit` (plain Node).
//
// TanStack decides it runs on a server when `window` is missing at load (no interval then), so a bare `window` is put
// in place before it is imported.

let core: typeof import("@tanstack/react-query");

// 60 s, not vitest's 10 s hook limit: a cold import on a loaded PC can pass 10 s.
beforeAll(async () => {
  vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined });
  core = await import("@tanstack/react-query");
}, 60_000);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const isTimer = (context: QueryFunctionContext) => timerCall(context).contextValues?.get(TIMER_CALL) ?? false;

describe("a polled read", () => {
  it("its first read is the page's; every refresh of the interval is a timer's call", async () => {
    const client = new core.QueryClient();
    const seen: boolean[] = [];
    const observer = new core.QueryObserver(client, {
      queryKey: ["notifications", "1", { unread: true }],
      refetchInterval: 60_000,
      queryFn: async (context) => {
        seen.push(isTimer(context));

        return 3;
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);

    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([false]);

    await vi.advanceTimersByTimeAsync(60_000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen).toEqual([false, true, true]);

    unsubscribe();
    client.clear();
  });

  it("a read whose interval is off right now (a function answering false — no file running) is the page's", async () => {
    const client = new core.QueryClient();
    const seen: boolean[] = [];
    let running = true;
    const observer = new core.QueryObserver(client, {
      queryKey: ["settlementImports", "1", { fileId: "9" }],
      refetchInterval: () => (running ? 5_000 : false),
      queryFn: async (context) => {
        seen.push(isTimer(context));

        return running ? "RUNNING" : "DONE";
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);

    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(seen).toEqual([false, true]);

    // The file finished: the poll stops, and a read the page asks for again (an import ended) is the page's.
    running = false;
    await observer.refetch();
    expect(seen).toEqual([false, true, false]);

    unsubscribe();
    client.clear();
  });

  it("a read that is not polled is never a timer's call", async () => {
    const client = new core.QueryClient();
    const seen: boolean[] = [];
    const observer = new core.QueryObserver(client, {
      queryKey: ["orders", "1"],
      queryFn: async (context) => {
        seen.push(isTimer(context));

        return 1;
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);

    await vi.advanceTimersByTimeAsync(0);
    await observer.refetch();
    expect(seen).toEqual([false, false]);

    unsubscribe();
    client.clear();
  });
});
