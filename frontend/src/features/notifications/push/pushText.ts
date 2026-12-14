import type { i18n as I18n } from "i18next";

import { NotificationKindSchema } from "../../../gen/warehouse/notification/v1/notification_pb";
import { NotificationKind, kindSpec } from "../notificationKinds";

// THE PUSH'S WORDS — what the service worker (public/sw.js) builds a push's sentence from, in the person's language
// (`the-notifications-are-pushed-through-fcm`, *on the device*: the list's sentence, in the person's language).
//
// The worker is plain JavaScript with no i18n of its own, and the language is this browser's choice
// (i18n/language.ts), so the app leaves the words for its CURRENT language in Cache Storage — on every open with push
// allowed and on every language change. They are the list's own keys, read raw: `{{ref}}` and `{{other}}` stay for
// the worker to fill exactly as `recordOf` fills them (notificationKinds.ts), so a push and the list never word one
// item two ways — `push.test.ts` proves it for every kind in both languages.
//
//   warehouse-push (cache) → /__push/text.json
//   { lang, generic, other: {text, record}, kinds: { "NOTIFICATION_KIND_RESTOCK_CREATED": {text, record, …}, … } }
//
// ⚠ The two names below are also in public/sw.js (it cannot import them): push.test.ts checks they match.

export const PUSH_WORDS_CACHE = "warehouse-push";
export const PUSH_WORDS_URL = "/__push/text.json";

/** One kind's words: what the actor did, and how the record is named. */
export interface PushKindWords {
  text: string;
  record: string;
  recordWithOther?: string;
  refIsActor?: boolean;
}

export interface PushWords {
  lang: string;
  /** A push that carries no item it can name. */
  generic: string;
  /** A kind this build does not know — as the list draws it. */
  other: PushKindWords;
  /** Keyed by the kind's PROTO name — the push's protojson names its kind so. */
  kinds: Record<string, PushKindWords>;
}

/** The words for `lang`, from the app's catalogs — the list's own keys, unfilled. */
export function pushWordsOf(i18n: I18n, lang: string): PushWords {
  const raw = (key: string): string => {
    const value = i18n.getResource(lang, "translation", key) ?? i18n.getResource("en", "translation", key);

    return typeof value === "string" ? value : key;
  };
  const wordsOf = (kind: NotificationKind): PushKindWords => {
    const spec = kindSpec(kind);

    return {
      text: raw(spec.text),
      record: raw(spec.record),
      ...(spec.recordWithOther ? { recordWithOther: raw(spec.recordWithOther) } : {}),
      ...(spec.refIsActor ? { refIsActor: true } : {}),
    };
  };

  const kinds: Record<string, PushKindWords> = {};
  for (const value of NotificationKindSchema.values) {
    if (value.number !== NotificationKind.UNSPECIFIED) {
      kinds[value.name] = wordsOf(value.number);
    }
  }

  return { lang, generic: raw("notification.push.generic"), other: wordsOf(NotificationKind.UNSPECIFIED), kinds };
}

/** Leaves the words where the service worker reads them. */
export async function writePushWords(words: PushWords): Promise<void> {
  const cache = await caches.open(PUSH_WORDS_CACHE);
  await cache.put(PUSH_WORDS_URL, new Response(JSON.stringify(words), { headers: { "Content-Type": "application/json" } }));
}
