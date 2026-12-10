// A BROWSER'S PUSH, FAKED — the live feed's push seam (src/features/notifications/push/browserPush.ts `PushBrowser`) for
// the stories of the live push (backlog #335): a story picks where the browser stands and what the person answers its
// prompt, and reads back what the app asked of it. Make a FRESH one per story — the app registers a device once per
// seam and person in a page load.

import { NotificationDevicePlatform } from "../src/gen/warehouse/notification/v1/notification_pb";
import type { PushBrowser } from "../src/features/notifications/push/browserPush";
import type { PushWords } from "../src/features/notifications/push/pushText";
import type { PushPermission } from "../src/features/notifications/pushState";

export interface FakePushBrowser extends PushBrowser {
  /** How many times the app opened the browser's prompt. */
  asked: number;
  /** The words the app last left for the service worker — `undefined` until it left any. */
  words: PushWords | undefined;
  /** The person changes it in the browser's own settings: the app is told. */
  change(next: PushPermission): void;
}

export function fakePushBrowser(
  start: PushPermission,
  {
    answer = "allowed",
    token = "story-token-1",
    tokenError,
  }: {
    /** Where the prompt leaves it — `"allowed"` (Allow), `"blocked"` (Block), `"unasked"` (closed). */
    answer?: PushPermission;
    token?: string;
    /** The token cannot be had (Firebase refused): `token()` fails with it. */
    tokenError?: Error;
  } = {},
): FakePushBrowser {
  let permission = start;
  const listeners = new Set<() => void>();

  const fake: FakePushBrowser = {
    asked: 0,
    words: undefined,
    permission: () => permission,
    ask: async () => {
      fake.asked += 1;
      if (permission === "unasked") {
        permission = answer;
      }

      return permission;
    },
    token: async () => {
      if (tokenError) {
        throw tokenError;
      }

      return token;
    },
    platform: () => NotificationDevicePlatform.WEB,
    watch: (onChange) => {
      listeners.add(onChange);

      return () => listeners.delete(onChange);
    },
    writeWords: async (words) => {
      fake.words = words;
    },
    change: (next) => {
      permission = next;
      listeners.forEach((listener) => listener());
    },
  };

  return fake;
}
