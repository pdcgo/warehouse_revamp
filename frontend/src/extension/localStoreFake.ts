import type { LocalStore } from "./platform";

// A `LocalStore` held in memory — platform.ts's `chrome.storage.local` seam for a unit test or a story (a story spies
// `extensionLocalStore`'s methods onto one: it is Chrome's, and a story has no Chrome). Every write is logged in order,
// so a test can say what was kept, what was forgotten, and that nothing was written at all.

/** One write the code made: a `set` with its value, or a `remove`. */
export type LocalStoreWrite = { set: string; value: string } | { remove: string };

export interface FakeLocalStore extends LocalStore {
  /** What is kept now, by key. */
  values: Map<string, string>;
  /** Every `set` and `remove`, in order. */
  writes: LocalStoreWrite[];
}

/** A fresh fake store holding `initial`. */
export function fakeLocalStore(initial: Record<string, string> = {}): FakeLocalStore {
  const values = new Map(Object.entries(initial));
  const writes: LocalStoreWrite[] = [];

  return {
    values,
    writes,
    get: async (key) => values.get(key),
    set: async (key, value) => {
      writes.push({ set: key, value });
      values.set(key, value);
    },
    remove: async (key) => {
      writes.push({ remove: key });
      values.delete(key);
    },
  };
}
