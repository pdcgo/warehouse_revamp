import { NotificationDevicePlatform } from "../../../gen/warehouse/notification/v1/notification_pb";
import type { PushPermission } from "../pushState";
import { pushTokenFor } from "./pushToken";
import { writePushWords } from "./pushText";
import type { PushWords } from "./pushText";

// THIS BROWSER AND PUSH — everything the live feed reads from, or asks of, the browser itself
// (`the-notifications-are-pushed-through-fcm`; the states and what each screen says: ../pushState.ts).
//
//   | what                | how                                                                                  |
//   | ------------------- | ------------------------------------------------------------------------------------ |
//   | where it stands     | an iPhone outside its home screen → needsHomeScreen (web push only from there, iOS    |
//   |                     | 16.4+); no service worker / Push API / Notification → unsupported; else the browser's |
//   |                     | Notification permission: default → unasked, denied → blocked, granted → allowed       |
//   | asking              | the browser's own prompt — only from *Aktifkan* and the profile's switch, never at    |
//   |                     | sign-in                                                                              |
//   | the token           | the app's service worker /sw.js registered at the root scope, then Firebase's token   |
//   |                     | for it, or the fake sender's (pushToken.ts)                                           |
//   | a change            | the browser's permission changed in its own settings: read again (the Permissions    |
//   |                     | API's change, and on every return to the window for a browser without it)            |
//
// `PushBrowser` is the seam: the live feed takes `realPushBrowser`; a story hands in a fake of its own.

export interface PushBrowser {
  /** Where this browser stands on push now. */
  permission(): PushPermission;
  /** The browser's own prompt — where it stands after the person answered (or closed it). */
  ask(): Promise<PushPermission>;
  /** This device's push token — the service worker registered first. */
  token(): Promise<string>;
  /** The kind of device, recorded with the token. */
  platform(): NotificationDevicePlatform;
  /** `onChange` runs when the permission may have changed; answers the stop. */
  watch(onChange: () => void): () => void;
  /** Leaves this language's words where the service worker builds a push's sentence from them. */
  writeWords(words: PushWords): Promise<void>;
}

/** What the app can tell about a browser — apart, so the rule is tested without one. */
export interface PushFacts {
  /** The Notification permission, or `null` when the browser has no Notification at all. */
  notification: NotificationPermission | null;
  serviceWorker: boolean;
  pushManager: boolean;
  /** An iPhone or iPad. */
  ios: boolean;
  /** Opened from the home screen (standalone), not in a Safari tab. */
  standalone: boolean;
}

/** The rule: where a browser with these facts stands on push. */
export function pushPermissionOf(facts: PushFacts): PushPermission {
  // Before the API checks: Safari in an iPhone's tab has no push at all, and the answer there is the home screen.
  if (facts.ios && !facts.standalone) {
    return "needsHomeScreen";
  }

  if (!facts.serviceWorker || !facts.pushManager || facts.notification === null) {
    return "unsupported";
  }

  switch (facts.notification) {
    case "granted":
      return "allowed";
    case "denied":
      return "blocked";
    default:
      return "unasked";
  }
}

/** An iPhone or iPad — an iPad on iPadOS says *Macintosh*, but has a touch screen. */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** The device kind recorded with a token: the web app on an iPhone, on Android, else a desktop browser. */
export function platformOf(userAgent: string, maxTouchPoints: number): NotificationDevicePlatform {
  if (isIos(userAgent, maxTouchPoints)) {
    return NotificationDevicePlatform.IOS;
  }

  return /Android/i.test(userAgent) ? NotificationDevicePlatform.ANDROID : NotificationDevicePlatform.WEB;
}

/** The app's one service worker — at the root, so its pushes open any page of the app. */
export const PUSH_WORKER_URL = "/sw.js";

function browserFacts(): PushFacts {
  const nav = window.navigator as Navigator & { standalone?: boolean };

  return {
    notification: "Notification" in window ? window.Notification.permission : null,
    serviceWorker: "serviceWorker" in nav,
    pushManager: "PushManager" in window,
    ios: isIos(nav.userAgent, nav.maxTouchPoints ?? 0),
    standalone: nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true,
  };
}

async function registerWorker(): Promise<ServiceWorkerRegistration> {
  await window.navigator.serviceWorker.register(PUSH_WORKER_URL, { scope: "/" });

  // The ACTIVE worker — Firebase subscribes the push through it.
  return window.navigator.serviceWorker.ready;
}

export const realPushBrowser: PushBrowser = {
  permission: () => pushPermissionOf(browserFacts()),

  ask: async () => {
    if (pushPermissionOf(browserFacts()) === "unasked") {
      await window.Notification.requestPermission();
    }

    return pushPermissionOf(browserFacts());
  },

  token: async () => pushTokenFor(await registerWorker()),

  platform: () => platformOf(window.navigator.userAgent, window.navigator.maxTouchPoints ?? 0),

  watch: (onChange) => {
    let stopped = false;
    let status: PermissionStatus | null = null;

    void window.navigator.permissions
      ?.query({ name: "notifications" })
      .then((s) => {
        if (stopped) {
          return;
        }
        status = s;
        status.addEventListener("change", onChange);
      })
      .catch(() => {
        // No Permissions API for notifications (Safari): the return to the window below covers it.
      });

    window.addEventListener("focus", onChange);

    return () => {
      stopped = true;
      status?.removeEventListener("change", onChange);
      window.removeEventListener("focus", onChange);
    };
  },

  writeWords: (words) => writePushWords(words),
};
