// THIS DEVICE'S PUSH TOKEN (`the-notifications-are-pushed-through-fcm`, docs/business/notification/context_decision.md).
//
//   | the build                                   | the token                                                          |
//   | ------------------------------------------- | ------------------------------------------------------------------ |
//   | its env carries the five VITE_FIREBASE_*    | Firebase's (`firebase/messaging` getToken on the app's own service |
//   | (a deploy with the owner's Firebase project) | worker, /sw.js) — FCM pushes to this browser                       |
//   | without them — dev, e2e, the stable build   | the FAKE sender's: `fake-web-<uuid>`, kept in this browser          |
//   |                                             | (FAKE_TOKEN_KEY) — the server's fake records what it would push to  |
//   |                                             | it at GET /dev/notification-pushes?token=… (#334)                   |
//
// The web config and the VAPID key are PUBLIC (they name the Firebase project; only the server's credentials can send),
// yet never committed: the build reads them from its environment (`frontend/.env.local` is git-ignored, or the build's
// own env). Firebase's library is loaded only in the first case, as its own chunk — a build without the keys never
// fetches it.

/** The five values a deploy's build needs for real pushes — every one, or none is used. */
export const FIREBASE_ENV = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_MESSAGING_SENDER_ID",
  "VITE_FIREBASE_APP_ID",
  "VITE_FIREBASE_VAPID_KEY",
] as const;

export interface FirebaseWebConfig {
  apiKey: string;
  projectId: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
}

/** The Firebase web config the build carries, or `null` (a missing or empty value): the fake sender's token then. */
export function firebaseConfigOf(env: Record<string, unknown>): FirebaseWebConfig | null {
  const value = (name: (typeof FIREBASE_ENV)[number]) => {
    const v = env[name];

    return typeof v === "string" ? v.trim() : "";
  };
  const [apiKey, projectId, messagingSenderId, appId, vapidKey] = FIREBASE_ENV.map(value);

  if (!apiKey || !projectId || !messagingSenderId || !appId || !vapidKey) {
    return null;
  }

  return { apiKey, projectId, messagingSenderId, appId, vapidKey };
}

/** Where a build without Firebase keeps this browser's fake token — an e2e plants `fake-dead-…` / `fake-fail-…` here. */
export const FAKE_TOKEN_KEY = "warehouse.push.fakeToken";

/** This browser's fake token: made once, kept, so every open registers the same device. */
export function fakeToken(store: Pick<Storage, "getItem" | "setItem">): string {
  const kept = store.getItem(FAKE_TOKEN_KEY);
  if (kept) {
    return kept;
  }

  const token = `fake-web-${crypto.randomUUID()}`;
  store.setItem(FAKE_TOKEN_KEY, token);

  return token;
}

/** The token for this browser, its push going to the service worker `registration` — Firebase's or the fake's. */
export async function pushTokenFor(registration: ServiceWorkerRegistration): Promise<string> {
  const config = firebaseConfigOf(import.meta.env);

  if (config === null) {
    return fakeToken(window.localStorage);
  }

  const [{ getApp, getApps, initializeApp }, { getMessaging, getToken }] = await Promise.all([
    import("firebase/app"),
    import("firebase/messaging"),
  ]);
  const app =
    getApps().length > 0
      ? getApp()
      : initializeApp({
          apiKey: config.apiKey,
          projectId: config.projectId,
          messagingSenderId: config.messagingSenderId,
          appId: config.appId,
        });

  return getToken(getMessaging(app), { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
}
