// WHAT THE SERVICE WORKER TELLS AN OPEN WINDOW (public/sw.js) — listened for once, by main.tsx, on every page of the
// app (the sign-in page too: a tap there goes on to the record once the person is in).
//
//   | message                                 | the app                                                          |
//   | --------------------------------------- | ---------------------------------------------------------------- |
//   | `{type: "notification-open", url}`      | goes to the push's page (/notifications/open?push=…) — a tap on a |
//   |                                         | push while a window was open: the worker focused it               |
//   | `{type: "notification-pushed", teamId}` | that team's count read again — the item may be the menu's own     |

/** The app's page a push's tap opens — also in public/sw.js (`OPEN_PATH`); push.test.ts checks they match. */
export const PUSH_OPEN_PATH = "/notifications/open";

export interface PushWorkerHandlers {
  open: (url: string) => void;
  pushed: (teamId: bigint | null) => void;
}

function teamIdOf(value: unknown): bigint | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }

  return BigInt(value);
}

/** What one message asks for — apart, so the rule is tested without a worker. */
export function readWorkerMessage(
  data: unknown,
): { kind: "open"; url: string } | { kind: "pushed"; teamId: bigint | null } | null {
  if (!data || typeof data !== "object") {
    return null;
  }

  const message = data as { type?: unknown; url?: unknown; teamId?: unknown };

  // Only the push's own page — never somewhere a message names.
  if (message.type === "notification-open" && typeof message.url === "string" && message.url.startsWith(`${PUSH_OPEN_PATH}?`)) {
    return { kind: "open", url: message.url };
  }

  if (message.type === "notification-pushed") {
    return { kind: "pushed", teamId: teamIdOf(message.teamId) };
  }

  return null;
}

/** Listens for the worker's messages; answers the stop. A browser with no service workers: nothing to listen to. */
export function listenToPushWorker(handlers: PushWorkerHandlers): () => void {
  const container = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
  if (!container) {
    return () => {};
  }

  const onMessage = (event: MessageEvent) => {
    const message = readWorkerMessage(event.data);

    if (message?.kind === "open") {
      handlers.open(message.url);
    } else if (message?.kind === "pushed") {
      handlers.pushed(message.teamId);
    }
  };

  container.addEventListener("message", onMessage);
  // A listener added this way waits for this call before the messages queued since the page loaded are delivered.
  container.startMessages();

  return () => container.removeEventListener("message", onMessage);
}
