import { create, toJsonString } from "@bufbuild/protobuf";
import i18next from "i18next";
import { beforeAll, describe, expect, it } from "vitest";

import swCode from "../../../../public/sw.js?raw";
import {
  NotificationDevicePlatform,
  NotificationKind,
  NotificationPushSchema,
} from "../../../gen/warehouse/notification/v1/notification_pb";
import en from "../../../i18n/locales/en.json";
import id from "../../../i18n/locales/id.json";
import { kindSpec, recordOf } from "../notificationKinds";
import type { NotificationItem } from "../notificationKinds";
import { isIos, platformOf, pushPermissionOf } from "./browserPush";
import type { PushFacts } from "./browserPush";
import { parsePush, pushOpenStep } from "./pushOpen";
import { PUSH_WORDS_CACHE, PUSH_WORDS_URL, pushWordsOf } from "./pushText";
import type { PushWords } from "./pushText";
import { FAKE_TOKEN_KEY, fakeToken, firebaseConfigOf } from "./pushToken";
import { PUSH_OPEN_PATH, readWorkerMessage } from "./workerMessages";

// THE LIVE PUSH'S RULES (backlog #335, `the-notifications-are-pushed-through-fcm`) — the service worker's own code
// (public/sw.js, run here as the browser runs it), the browser's states, the token, a push's tap, the worker's messages.

// ── public/sw.js, loaded as it is ───────────────────────────────────────────────────────────────

interface SwText {
  title: string;
  body: string;
}

interface WarehousePush {
  pushOf: (payload: unknown) => { raw: string; push: unknown } | null;
  pushText: (push: unknown, words: PushWords | null) => SwText;
  openUrlOf: (raw: string) => string;
  TEXT_CACHE: string;
  TEXT_URL: string;
}

/** The worker's file run with a `self` of our own — no events, no registration: only its pure parts. */
function loadWorker(): WarehousePush {
  const self: { warehousePush?: WarehousePush } = {};
  new Function("self", swCode)(self);

  return self.warehousePush!;
}

const sw = loadWorker();
const i18n = i18next.createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: { en: { translation: en }, id: { translation: id } },
    lng: "en",
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
});

const CONTRACT_KINDS = Object.values(NotificationKind).filter(
  (v): v is NotificationKind => typeof v === "number" && v !== NotificationKind.UNSPECIFIED,
);

/** A push as the server sends it (#334): the NotificationPush's protojson — what FCM carries under `push`. */
function pushJson(kind: NotificationKind, otherTeamName = ""): string {
  return toJsonString(
    NotificationPushSchema,
    create(NotificationPushSchema, {
      teamId: 11n,
      teamName: "Gudang Pusat",
      notification: {
        id: 9001n,
        kind,
        occurredAtUnix: 1_765_000_000n,
        recordId: 102n,
        actorTeamId: 12n,
        actorTeamName: "Toko Melati",
        otherTeamId: otherTeamName ? 14n : 0n,
        otherTeamName,
        read: false,
      },
    }),
  );
}

const itemOf = (kind: NotificationKind, otherTeamName = ""): NotificationItem => ({
  id: "9001",
  kind,
  actorTeamId: 12n,
  actorTeamName: "Toko Melati",
  otherTeamName,
  recordId: "102",
  createdAt: 1_765_000_000n,
  read: false,
});

describe("public/sw.js — a push's words", () => {
  it("names the same cache and address the app writes the words to, and opens the app's own page", () => {
    expect(sw.TEXT_CACHE).toBe(PUSH_WORDS_CACHE);
    expect(sw.TEXT_URL).toBe(PUSH_WORDS_URL);
    expect(sw.openUrlOf('{"a":1}')).toBe(`${PUSH_OPEN_PATH}?push=${encodeURIComponent('{"a":1}')}`);
  });

  it("reads the push from FCM's data message, and nothing else", () => {
    const raw = pushJson(NotificationKind.RESTOCK_CREATED);
    expect(sw.pushOf({ data: { push: raw }, from: "1234", fcmMessageId: "x" })?.raw).toBe(raw);
    expect(sw.pushOf({ data: {} })).toBeNull();
    expect(sw.pushOf({ data: { push: "not json" } })).toBeNull();
    expect(sw.pushOf(null)).toBeNull();
  });

  // The push says what the list says — every kind, both languages, with and without a transfer's other warehouse.
  for (const lang of ["en", "id"] as const) {
    it(`builds the list's sentence for every kind, in ${lang}`, () => {
      const t = i18n.getFixedT(lang);
      const words = pushWordsOf(i18n, lang);

      for (const kind of CONTRACT_KINDS) {
        for (const other of ["", "Gudang Cabang"]) {
          const found = sw.pushOf({ data: { push: pushJson(kind, other) } });
          const item = itemOf(kind, other);
          const record = recordOf(item);

          expect(sw.pushText(found!.push, words), `${NotificationKind[kind]} ${other}`).toEqual({
            title: `Toko Melati ${t(kindSpec(kind).text)}`,
            body: `${t(record.key, record.values)} · Gudang Pusat`,
          });
        }
      }
    });
  }

  it("draws a kind this build does not know as the list does", () => {
    const words = pushWordsOf(i18n, "id");
    const raw = pushJson(NotificationKind.RESTOCK_CREATED).replace("NOTIFICATION_KIND_RESTOCK_CREATED", "NOTIFICATION_KIND_FROM_A_NEWER_SERVER");
    const text = sw.pushText(sw.pushOf({ data: { push: raw } })!.push, words);
    expect(text.title).toBe(`Toko Melati ${i18n.getFixedT("id")("notification.kind.other")}`);
  });

  it("still says something before the app left any words", () => {
    const text = sw.pushText(sw.pushOf({ data: { push: pushJson(NotificationKind.RESTOCK_CREATED) } })!.push, null);
    expect(text.title).toBe("Toko Melati did something that concerns this team");
    expect(text.body).toBe("#102 · Gudang Pusat");
  });

  it("the words carry every kind the contract names, by its proto name, in both languages", () => {
    for (const lang of ["en", "id"] as const) {
      const words = pushWordsOf(i18n, lang);
      expect(Object.keys(words.kinds)).toHaveLength(CONTRACT_KINDS.length);
      expect(words.lang).toBe(lang);
      expect(words.generic).toBe(i18n.getFixedT(lang)("notification.push.generic"));
      expect(words.generic).not.toBe("notification.push.generic");
      for (const kindWords of Object.values(words.kinds)) {
        expect(kindWords.text).not.toMatch(/^notification\./);
        expect(kindWords.record).not.toMatch(/^notification\./);
      }
    }
  });
});

// ── the browser ─────────────────────────────────────────────────────────────────────────────────

const desktop: PushFacts = { notification: "default", serviceWorker: true, pushManager: true, ios: false, standalone: false };

describe("pushPermissionOf — where a browser stands", () => {
  it("is the browser's permission where push exists", () => {
    expect(pushPermissionOf(desktop)).toBe("unasked");
    expect(pushPermissionOf({ ...desktop, notification: "granted" })).toBe("allowed");
    expect(pushPermissionOf({ ...desktop, notification: "denied" })).toBe("blocked");
  });

  it("an iPhone outside its home screen needs the home screen — whatever its APIs say", () => {
    expect(pushPermissionOf({ ...desktop, ios: true, notification: null, pushManager: false })).toBe("needsHomeScreen");
    expect(pushPermissionOf({ ...desktop, ios: true, standalone: true, notification: "granted" })).toBe("allowed");
  });

  it("no service worker, no Push API or no Notification: no push at all", () => {
    expect(pushPermissionOf({ ...desktop, serviceWorker: false })).toBe("unsupported");
    expect(pushPermissionOf({ ...desktop, pushManager: false })).toBe("unsupported");
    expect(pushPermissionOf({ ...desktop, notification: null })).toBe("unsupported");
  });
});

describe("the device kind", () => {
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
  const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15";
  const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
  const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";

  it("tells an iPhone and an iPad (which says Macintosh, with a touch screen) from a Mac", () => {
    expect(isIos(IPHONE, 5)).toBe(true);
    expect(isIos(IPAD, 5)).toBe(true);
    expect(isIos(IPAD, 0)).toBe(false);
  });

  it("records IOS, ANDROID or WEB", () => {
    expect(platformOf(IPHONE, 5)).toBe(NotificationDevicePlatform.IOS);
    expect(platformOf(ANDROID, 5)).toBe(NotificationDevicePlatform.ANDROID);
    expect(platformOf(WINDOWS, 0)).toBe(NotificationDevicePlatform.WEB);
  });
});

// ── the token ───────────────────────────────────────────────────────────────────────────────────

describe("the token", () => {
  const FULL = {
    VITE_FIREBASE_API_KEY: "key",
    VITE_FIREBASE_PROJECT_ID: "pdc",
    VITE_FIREBASE_MESSAGING_SENDER_ID: "123",
    VITE_FIREBASE_APP_ID: "1:123:web:abc",
    VITE_FIREBASE_VAPID_KEY: "BPublic",
  };

  it("is Firebase's only when the build carries all five values", () => {
    expect(firebaseConfigOf(FULL)).toEqual({ apiKey: "key", projectId: "pdc", messagingSenderId: "123", appId: "1:123:web:abc", vapidKey: "BPublic" });
    expect(firebaseConfigOf({})).toBeNull();
    expect(firebaseConfigOf({ ...FULL, VITE_FIREBASE_VAPID_KEY: "  " })).toBeNull();
    expect(firebaseConfigOf({ ...FULL, VITE_FIREBASE_APP_ID: undefined })).toBeNull();
  });

  it("is the fake sender's otherwise: made once and kept, so every open registers the same device", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    const first = fakeToken(store);
    expect(first).toMatch(/^fake-web-[0-9a-f-]{36}$/);
    expect(fakeToken(store)).toBe(first);

    // An e2e plants the fake's failures (#334: fake-dead- / fake-fail-).
    kept.set(FAKE_TOKEN_KEY, "fake-dead-e2e");
    expect(fakeToken(store)).toBe("fake-dead-e2e");
  });
});

// ── a push's tap ────────────────────────────────────────────────────────────────────────────────

describe("pushOpenStep — a push's tap", () => {
  const push = parsePush(pushJson(NotificationKind.RESTOCK_ACCEPTED));

  it("reads the push the service worker put in the address", () => {
    expect(push?.teamId).toBe(11n);
    expect(push?.notification?.kind).toBe(NotificationKind.RESTOCK_ACCEPTED);
    expect(parsePush("not json")).toBeNull();
    expect(parsePush(null)).toBeNull();
  });

  it("opens the item in this tab's team", () => {
    const step = pushOpenStep(push, 11n, [11n, 12n]);
    expect(step.kind).toBe("open");
    expect(step.kind === "open" && step.item).toMatchObject({ id: "9001", recordId: "102", kind: NotificationKind.RESTOCK_ACCEPTED });
  });

  it("switches this tab to the push's team when the person is in it", () => {
    expect(pushOpenStep(push, 12n, [11n, 12n])).toEqual({ kind: "switch", teamId: 11n });
  });

  it("goes home for a team the person is no longer in, or a push it cannot read", () => {
    expect(pushOpenStep(push, 12n, [12n])).toEqual({ kind: "home" });
    expect(pushOpenStep(null, 12n, [11n, 12n])).toEqual({ kind: "home" });
    expect(pushOpenStep(parsePush('{"teamId":"11"}'), 11n, [11n])).toEqual({ kind: "home" });
  });
});

// ── the worker's messages ───────────────────────────────────────────────────────────────────────

describe("readWorkerMessage", () => {
  it("goes only to the push's own page", () => {
    expect(readWorkerMessage({ type: "notification-open", url: `${PUSH_OPEN_PATH}?push=x` })).toEqual({
      kind: "open",
      url: `${PUSH_OPEN_PATH}?push=x`,
    });
    expect(readWorkerMessage({ type: "notification-open", url: "https://elsewhere.test/" })).toBeNull();
    expect(readWorkerMessage({ type: "notification-open", url: "/settings" })).toBeNull();
  });

  it("reads a push's team for its bell", () => {
    expect(readWorkerMessage({ type: "notification-pushed", teamId: "11" })).toEqual({ kind: "pushed", teamId: 11n });
    expect(readWorkerMessage({ type: "notification-pushed", teamId: "" })).toEqual({ kind: "pushed", teamId: null });
    expect(readWorkerMessage("hello")).toBeNull();
  });
});
