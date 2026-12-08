import { NOTE_SOURCE, isWalletTransactionsRequest, walletFilterOfBody } from "./protocol";
import type { FilterNote } from "./protocol";

// THE WALLET PAGE'S HOOK — the MAIN-world content script (entries/content/walletFilterMain.ts) on Seller Centre's wallet
// page, in BOTH builds (penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian follows the page's
// filter*). It runs with the page's own JavaScript and before it (`document_start`), and wraps the page's `fetch` and
// `XMLHttpRequest` to READ each `get_wallet_transactions` body as it goes out: the filter it asks is posted to the
// isolated bridge (bridge.ts) on the page's own window. The request itself is NEVER changed — the same arguments go on
// to the page's own fetch / open / send, with the same `this`, and the page gets its own answer; whatever the reading
// fails at is swallowed, so the page never meets an error of ours.
//   another address, or a body that is not the filter's JSON   → nothing posted
//   a body carrying a `cursor` (the page loading more)         → nothing posted: the same filter, not a new one
//   a Request object's body                                    → read from a CLONE; the page's own body is untouched

/** The page's window, as the hook uses it — the real `window`, or a fake in a unit test. */
export interface HookedWindow {
  readonly location: { readonly href: string; readonly origin: string };
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  readonly XMLHttpRequest: { readonly prototype: { open: XMLHttpRequest["open"]; send: XMLHttpRequest["send"] } };
  postMessage(message: unknown, targetOrigin: string): void;
}

/** Wraps the page's fetch and XMLHttpRequest — once, at the script's start. */
export function hookWalletRequests(win: HookedWindow): void {
  const note = (url: string | undefined, body: unknown) => {
    if (!isWalletTransactionsRequest(url, win.location.href)) {
      return;
    }

    const filter = walletFilterOfBody(body);

    if (filter !== undefined) {
      const message: FilterNote = { source: NOTE_SOURCE, filter };

      win.postMessage(message, win.location.origin);
    }
  };

  const pageFetch = win.fetch;

  win.fetch = function (this: unknown, ...args: [RequestInfo | URL, RequestInit?]) {
    try {
      readFetch(args, note, win.location.href);
    } catch {
      // Reading is ours; the page's request goes on whatever happened here.
    }

    return Reflect.apply(pageFetch, this, args) as Promise<Response>;
  };

  const xhr = win.XMLHttpRequest.prototype;
  const pageOpen = xhr.open;
  const pageSend = xhr.send;
  // Each request's address, from its `open` — `send` carries only the body.
  const addresses = new WeakMap<object, string>();

  xhr.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    try {
      addresses.set(this, addressOf(args[1]) ?? "");
    } catch {
      // As above: the page's own `open` runs regardless.
    }

    return Reflect.apply(pageOpen, this, args) as void;
  } as XMLHttpRequest["open"];

  xhr.send = function (this: XMLHttpRequest, ...args: unknown[]) {
    try {
      note(addresses.get(this), args[0]);
    } catch {
      // As above: the page's own `send` runs regardless.
    }

    return Reflect.apply(pageSend, this, args) as void;
  } as XMLHttpRequest["send"];
}

/** A request's address as fetch / open take it: a string, a URL or a Request. */
function addressOf(input: unknown): string | undefined {
  if (typeof input === "string") {
    return input;
  }

  if (input instanceof URL) {
    return input.href;
  }

  if (typeof input === "object" && input !== null && typeof (input as { url?: unknown }).url === "string") {
    return (input as { url: string }).url;
  }

  return undefined;
}

/** Reads a fetch's body — `init.body` when given, else a Request's own body through a clone (only for the wallet read). */
function readFetch(args: [RequestInfo | URL, RequestInit?], note: (url: string | undefined, body: unknown) => void, pageHref: string): void {
  const [input, init] = args;
  const url = addressOf(input);

  if (init?.body !== undefined && init.body !== null) {
    note(url, init.body);

    return;
  }

  if (typeof Request !== "undefined" && input instanceof Request && isWalletTransactionsRequest(url, pageHref)) {
    void input
      .clone()
      .text()
      .then(
        (text) => note(url, text),
        () => undefined,
      );
  }
}
