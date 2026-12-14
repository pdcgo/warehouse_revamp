// THE WEB APP'S SERVICE WORKER — at the root scope (/sw.js). The app registers it once this browser allows push
// (src/features/notifications/push/browserPush.ts). It does ONE job: the team's notifications pushed through FCM
// (`the-notifications-are-pushed-through-fcm`, docs/business/notification/context_decision.md). It has NO fetch handler,
// so it never stands between the app and the network.
//
//   | event             | what it does                                                                            |
//   | ----------------- | --------------------------------------------------------------------------------------- |
//   | push              | FCM's DATA message — `{"data": {"push": "<NotificationPush as protojson>"}}` (#334) —   |
//   |                   | shown as the list's sentence in the person's language, built HERE from the words the    |
//   |                   | app left in Cache Storage for its language (`warehouse-push` → /__push/text.json,       |
//   |                   | written on every open and every language change: push/pushText.ts). Always shown, the   |
//   |                   | app open or not; an open window is also told, so its bell reads its count again         |
//   | notificationclick | the app on /notifications/open?push=<the same protojson>: an open window is focused and |
//   |                   | told to go there; else a new window opens there. That page switches to the push's team, |
//   |                   | marks the item read and opens its record (pages/notification-open)                      |
//
// ⚠ PLAIN JAVASCRIPT, NOT BUILT: Vite copies public/ as it is, so the dev server, the production build and the stable
// exe all serve it at the root. Its pure parts are `self.warehousePush`, so a unit test runs them as the browser does
// (src/features/notifications/push/push.test.ts) — keep them free of anything but the arguments.

/* eslint-disable no-restricted-globals */

(function () {
  "use strict";

  /** Where the app leaves this language's words for the sentence. */
  var TEXT_CACHE = "warehouse-push";
  var TEXT_URL = "/__push/text.json";
  /** The app's page a tap opens. */
  var OPEN_PATH = "/notifications/open";

  /** The words before the app ever left any (it always does when it turns push on — a guard, in English). */
  var FALLBACK = {
    lang: "en",
    generic: "New notification",
    other: { text: "did something that concerns this team", record: "#{{ref}}" },
    kinds: {},
  };

  /** The NotificationPush an FCM data message carries — `{raw, push}`, or null when it carries none. */
  function pushOf(payload) {
    var raw = payload && payload.data && payload.data.push;
    if (typeof raw !== "string" || raw === "") {
      return null;
    }

    try {
      var push = JSON.parse(raw);

      return push && typeof push === "object" ? { raw: raw, push: push } : null;
    } catch (e) {
      return null;
    }
  }

  function fill(template, values) {
    return String(template).replace(/\{\{(\w+)\}\}/g, function (whole, name) {
      return Object.prototype.hasOwnProperty.call(values, name) ? values[name] : whole;
    });
  }

  /**
   * The push as the list draws the item: the acting team and what it did (the list's one line) as the title; the record
   * line and the RECEIVING team — the push names it, a person may be in several — as the body.
   * `push` is the NotificationPush's protojson: uint64 as text, the kind by its proto name, an empty field left out.
   */
  function pushText(push, pack) {
    var words = pack && pack.kinds ? pack : FALLBACK;
    var n = (push && push.notification) || {};
    var kind = (words.kinds && words.kinds[n.kind]) || words.other || FALLBACK.other;
    var actor = n.actorTeamName || "";
    var ref = kind.refIsActor ? actor : String(n.recordId || "");
    var other = n.otherTeamName || "";
    var record =
      kind.recordWithOther && other !== "" ? fill(kind.recordWithOther, { ref: ref, other: other }) : fill(kind.record, { ref: ref });
    var team = (push && push.teamName) || "";

    return {
      title: actor === "" ? words.generic || FALLBACK.generic : actor + " " + kind.text,
      body: team === "" ? record : record + " · " + team,
    };
  }

  /** The app's page a tap on this push opens. */
  function openUrlOf(raw) {
    return OPEN_PATH + "?push=" + encodeURIComponent(raw);
  }

  self.warehousePush = { pushOf: pushOf, pushText: pushText, openUrlOf: openUrlOf, TEXT_CACHE: TEXT_CACHE, TEXT_URL: TEXT_URL };

  // A unit test loads this file with a `self` of its own and no events to listen to.
  if (typeof self.addEventListener !== "function" || !self.registration) {
    return;
  }

  async function readWords() {
    try {
      var cache = await caches.open(TEXT_CACHE);
      var answer = await cache.match(TEXT_URL);

      return answer ? await answer.json() : null;
    } catch (e) {
      return null;
    }
  }

  async function windows() {
    return self.clients.matchAll({ type: "window", includeUncontrolled: true });
  }

  async function showPush(data) {
    var payload = null;
    try {
      payload = data ? data.json() : null;
    } catch (e) {
      payload = null;
    }

    var words = await readWords();
    var found = pushOf(payload);

    if (!found) {
      // Every push must show something (the browser's rule for a push it delivers); one that carries no item says so.
      await self.registration.showNotification((words && words.generic) || FALLBACK.generic, { data: { url: "/" } });

      return;
    }

    var n = found.push.notification || {};
    var text = pushText(found.push, words);
    var seconds = Number(n.occurredAtUnix || 0);

    await self.registration.showNotification(text.title, {
      body: text.body,
      // One item, one notification: a push delivered twice replaces itself.
      tag: "notification-" + (n.id || found.raw.length),
      icon: "/icon-192.png",
      lang: (words && words.lang) || FALLBACK.lang,
      timestamp: seconds > 0 ? seconds * 1000 : Date.now(),
      data: { url: openUrlOf(found.raw) },
    });

    // An open window reads its bell's count again — the item may be its team's.
    (await windows()).forEach(function (client) {
      client.postMessage({ type: "notification-pushed", teamId: String(found.push.teamId || "") });
    });
  }

  async function openApp(url) {
    var open = await windows();
    var client =
      open.find(function (c) {
        return c.focused;
      }) ||
      open.find(function (c) {
        return c.visibilityState === "visible";
      }) ||
      open[0];

    if (client) {
      try {
        await client.focus();
      } catch (e) {
        // Focus is the browser's to grant; the page still goes to the record.
      }
      client.postMessage({ type: "notification-open", url: url });

      return;
    }

    await self.clients.openWindow(url);
  }

  self.addEventListener("install", function () {
    self.skipWaiting();
  });

  self.addEventListener("activate", function (event) {
    event.waitUntil(self.clients.claim());
  });

  self.addEventListener("push", function (event) {
    event.waitUntil(showPush(event.data));
  });

  self.addEventListener("notificationclick", function (event) {
    event.notification.close();
    var url = (event.notification.data && event.notification.data.url) || "/";
    event.waitUntil(openApp(url));
  });
})();
