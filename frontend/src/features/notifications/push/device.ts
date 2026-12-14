import { notificationClient } from "../../../api/clients";
import type { PushBrowser } from "./browserPush";

// THIS DEVICE ON THE SERVER — notification_service's devices (#334, docs/services/notification_service/rpc.md):
//
//   | when                                    | what                                                              |
//   | --------------------------------------- | ----------------------------------------------------------------- |
//   | every open with push allowed, and right | NotificationDeviceRegister(token, platform) — it keeps the token's |
//   | after the person allows it              | last-used fresh (a token unused for 3 months is removed:           |
//   |                                         | notifications-and-device-tokens-are-cleaned-up-after-three-months) |
//   |                                         | and moves a token another person held to this one                  |
//   | sign-out                                | NotificationDeviceUnregister(the token this browser registered) —  |
//   |                                         | a signed-out device gets no push                                   |
//
// ⚠ Imports no browser API and no Firebase: AuthContext calls `forgetPushDevice` at sign-out, and the extension's
// side panel signs out through the same AuthContext (its origin never registered a token, so it unregisters nothing).

/** The token this browser registered last — the one sign-out removes. */
export const PUSH_TOKEN_KEY = "warehouse.push.token";

/** How long sign-out waits for the server before it signs out anyway — sign-out never fails. */
const FORGET_WAIT_MS = 3000;

/** Registers this device's token for the signed-in person. Throws what the browser or the server answered. */
export async function registerPushDevice(browser: PushBrowser): Promise<void> {
  const token = await browser.token();

  await notificationClient.notificationDeviceRegister({ token, platform: browser.platform() });
  window.localStorage.setItem(PUSH_TOKEN_KEY, token);
}

/** Sign-out: this device's token off the person's devices — best-effort, never longer than FORGET_WAIT_MS. */
export async function forgetPushDevice(): Promise<void> {
  if (typeof window === "undefined") {
    return;
  }

  const token = window.localStorage.getItem(PUSH_TOKEN_KEY);
  if (!token) {
    return;
  }

  window.localStorage.removeItem(PUSH_TOKEN_KEY);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FORGET_WAIT_MS);

  try {
    await notificationClient.notificationDeviceUnregister({ token }, { signal: controller.signal });
  } catch {
    // The server unreachable: sign-out goes on; the token is removed by the 3-month sweep, or moves to whoever signs
    // in here next.
  } finally {
    window.clearTimeout(timer);
  }
}
