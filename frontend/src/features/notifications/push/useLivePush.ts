import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import type { PushPermission, PushState } from "../pushState";
import { usePushSetting, useSetPushSetting } from "../queries";
import type { PushBrowser } from "./browserPush";
import { registerPushDevice } from "./device";
import { pushWordsOf } from "./pushText";

// THE LIVE PUSH (backlog #335, `the-notifications-are-pushed-through-fcm`, on the accepted prototype's push states —
// `the-notification-prototype-is-accepted`): what the live feed hands the Notifikasi page's *Aktifkan notifikasi* row and the
// profile's *Notifikasi push* switch.
//
//   | when                               | what                                                                    |
//   | ---------------------------------- | ----------------------------------------------------------------------- |
//   | every open, push allowed           | this device's token registered for the person (once per page load and   |
//   |                                    | person) and the push's words left for the service worker in the         |
//   |                                    | current language — again on every language change                      |
//   | *Aktifkan* / the switch turned on  | the browser's own prompt; allowed → the token registered and the        |
//   | while never asked                  | person's switch ON (they asked for push); blocked → the row's how-to   |
//   | the switch turned on / off         | NotificationPushSettingSet — the person's, on every device and team;    |
//   | (allowed)                          | the device stays registered, so on again needs no new permission        |
//   | the browser's permission changes   | read again (its own settings — browserPush.ts `watch`)                  |
//
// The switch's answer is read only while the profile's section is on screen (`watchPush`) and the browser allows: no
// other screen draws it, and a browser that never allowed shows it off whatever it says.

export interface LivePush {
  push: PushState;
  askPush: () => void;
  setPushEnabled: (on: boolean) => void;
  watchPush: () => () => void;
  askingPush: boolean;
}

/** The people each browser seam registered in this page load — "every open" is once per open, not per render. */
const registered = new WeakMap<PushBrowser, Set<string>>();

function registeredIn(browser: PushBrowser): Set<string> {
  let people = registered.get(browser);
  if (!people) {
    people = new Set();
    registered.set(browser, people);
  }

  return people;
}

export function useLivePush(browser: PushBrowser, personId: bigint | undefined): LivePush {
  const { t, i18n } = useTranslation();
  const [permission, setPermission] = useState<PushPermission>(() => browser.permission());
  const [asking, setAsking] = useState(false);
  const [watching, setWatching] = useState(0);
  const allowed = permission === "allowed";
  const lang = i18n.language;

  useEffect(() => browser.watch(() => setPermission(browser.permission())), [browser]);

  // The words the service worker builds a push from, in this language.
  useEffect(() => {
    if (allowed) {
      void browser.writeWords(pushWordsOf(i18n, lang)).catch((err: unknown) => console.warn("push: the words", err));
    }
  }, [browser, i18n, lang, allowed]);

  // Every open: this device's token for the person — it keeps its last-used fresh.
  useEffect(() => {
    if (!allowed || personId === undefined) {
      return;
    }

    const people = registeredIn(browser);
    const who = personId.toString();
    if (people.has(who)) {
      return;
    }

    people.add(who);
    void registerPushDevice(browser).catch((err: unknown) => {
      // Nothing the person did: no toast — the next open tries again.
      people.delete(who);
      console.warn("push: registering this device", err);
    });
  }, [browser, allowed, personId]);

  const setting = usePushSetting(personId, allowed && watching > 0);
  const turn = useSetPushSetting(personId).mutate;

  const askPush = useCallback(() => {
    if (asking) {
      return;
    }

    setAsking(true);
    void (async () => {
      const who = personId?.toString();

      try {
        const after = await browser.ask();
        // This ask registers the device itself — the open's own registering must not do it a second time.
        if (after === "allowed" && who !== undefined) {
          registeredIn(browser).add(who);
        }
        setPermission(after);

        if (after !== "allowed") {
          return;
        }

        try {
          await browser.writeWords(pushWordsOf(i18n, i18n.language)).catch((err: unknown) => console.warn("push: the words", err));
          await registerPushDevice(browser);
          // They asked for push: their switch is on.
          turn(true);
        } catch (err) {
          if (who !== undefined) {
            registeredIn(browser).delete(who);
          }
          throw err;
        }
      } catch (err) {
        toaster.create({ type: "error", title: t("notification.push.askFailed"), description: rpcError(err) });
      } finally {
        setAsking(false);
      }
    })();
  }, [asking, browser, i18n, personId, t, turn]);

  const setPushEnabled = useCallback((on: boolean) => turn(on), [turn]);

  const watchPush = useCallback(() => {
    setWatching((n) => n + 1);

    return () => setWatching((n) => n - 1);
  }, []);

  const push = useMemo<PushState>(
    () => ({
      permission,
      // The server's default is on; a browser that does not allow shows the switch off whatever it says.
      enabled: setting.data ?? true,
      loading: allowed && watching > 0 && setting.isPending,
    }),
    [permission, allowed, watching, setting.data, setting.isPending],
  );

  return { push, askPush, setPushEnabled, watchPush, askingPush: asking };
}
