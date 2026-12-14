import { ConnectError, createClient } from "@connectrpc/connect";
import type { Client, ConnectRouter, Transport } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { carryOut } from "@san_remote/extension/background/commands";
import { setLink } from "@san_remote/extension/background/status";
import type { Link } from "@san_remote/extension/background/status";
import { readTarget } from "@san_remote/extension/background/target";
import { announcedServices, cancelAll, cancelCall, serveCall } from "@san_remote/extension/background/tunnel";
import { BrowserService } from "@san_remote/extension/gen/san/remote/v1/remote_pb";
import type { AttachResponse } from "@san_remote/extension/gen/san/remote/v1/remote_pb";
import { browserId, loadSettings } from "@san_remote/extension/settings";
import { createCallHandler } from "@wargasipil/connectrpc-service-worker";

import { hubChrome } from "../platform";
import type { HubChrome } from "../platform";

// THE DEV COPY'S LINK TO SAN REMOTE'S HUB (the-dev-copy-carries-san-remote,
// docs/technical/frontend/san_warehouse_extension_decision.md) — started by entries/background/dev.ts, the service worker
// of the copy `npm run dev` rebuilds (frontend/dist-extension/); the CS build never loads this file.
//
// The owner's San Remote (the submodule backend/pkgs/san_remote) drives a person's own signed-in browser: its extension
// attaches to `san_remote serve` (the hub) and runs the commands the hub sends down that stream. This module is San
// Remote's `extension/src/background/index.ts` attach loop, rebuilt around OUR service worker — index.ts itself is never
// imported, because it starts its OWN `serveServiceWorker` when it loads, and the worker has ONE (ours, main.ts):
//   attach       BrowserService.Attach, announcing our Connect services (`ShopeeOrderService`) as hub WORKER services
//   ping         every 20 s from the hub: the link is up; saving it (San Remote's setLink → chrome.storage) also keeps
//                Chrome from stopping the worker as idle
//   rpc_call     a Go / san_remote / curl caller's call to one of OUR services: run through `createCallHandler` over
//                OUR routes (the same routes the extension's pages reach over ports) and answered in pieces — San
//                Remote's tunnel.ts `serveCall`; rpc_cancel stops one
//   a command    tabs, open, navigate, close, focus, screenshot, exec: San Remote's commands.ts `carryOut`, answered
//                with BrowserService.Reply
//   it drops     retry after a backoff (1 s, doubling to 30 s); the "reattach" alarm wakes a stopped worker every
//                30 s to try again; a change of San Remote's settings (`server`, `name` in chrome.storage.local)
//                attaches again at once
// The hub's address is San Remote's own setting (default http://127.0.0.1:7476) — no screen of ours: the worker's
// console logs the link (chrome://extensions → the dev copy's "service worker" → Inspect).
// NOT here: San Remote's RemoteService to loopback websites, its popup / side panel / debug panel / ExtensionService.

/** How long the link waits before attaching again after it dropped: doubling from `firstMs` up to `maxMs` — a mutable
 *  object so a test can shorten it (and restore it). */
export const hubBackoff = { firstMs: 1000, maxMs: 30_000 };

/** The Connect transport to the hub at `baseUrl` — binary, as San Remote's index.ts: it skips fields this build does
 *  not know, so a newer hub works before the extension is reloaded. A mutable object: a unit test hands it a fake hub
 *  (`createRouterTransport`), so no network is touched. */
export const hubTransport = {
  create(baseUrl: string): Transport {
    return createConnectTransport({ baseUrl, useBinaryFormat: true });
  },
};

/** The name of the alarm that wakes a stopped worker to attach again, and how often (San Remote's). */
export const REATTACH_ALARM = "reattach";
const REATTACH_EVERY_MINUTES = 0.5;

export interface HubLinkOptions {
  /** OUR routes — the ones `serveServiceWorker` serves to the extension's pages (services/shopeeOrder.ts). */
  routes: (router: ConnectRouter) => void;
  /** Chrome's alarm, storage-change and manifest calls (platform.ts); a fake in a unit test. */
  chrome?: HubChrome;
  /** Where the link says how it is — the service worker's console. */
  log?: (line: string) => void;
}

export interface HubLink {
  /** The services announced to the hub as worker services. */
  readonly announced: readonly string[];
  /** Attaches now, unless an attach is already running. */
  attach(): Promise<void>;
}

/**
 * Starts the link: announces `routes`' services, attaches to the hub, and keeps it attached. ⚠ Call it at the worker's
 * TOP LEVEL (never after an `await`): the alarm and storage listeners must be added on the script's first run.
 */
export function startHubLink(options: HubLinkOptions): HubLink {
  const api = options.chrome ?? hubChrome;
  const log = options.log ?? ((line: string) => console.info(line));
  // The same routes our pages reach over ports, and San Remote's target interceptor (a worker service reads the
  // browser and tab the caller picked from the San-Remote-Browser / San-Remote-Tab headers).
  const hubCalls = createCallHandler({ routes: options.routes, interceptors: [readTarget] });
  const announced = announcedServices(hubCalls);

  let current: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let backoff = hubBackoff.firstMs;
  let told = "";

  // San Remote's setLink (its status, saved in chrome.storage.session), and one console line per change of state.
  async function link(state: Link): Promise<void> {
    const line =
      state.state === "connected"
        ? `San Remote: attached to ${state.server}, serving ${announced.join(", ") || "no worker service"}`
        : state.state === "connecting"
          ? `San Remote: attaching to ${state.server}`
          : `San Remote: not attached to ${state.server} (${state.error ?? "closed"}) — trying again in ${backoff / 1000} s`;

    if (line !== told) {
      told = line;
      log(line);
    }

    await setLink(state);
  }

  async function attach(): Promise<void> {
    if (current) return;
    clearTimeout(retry);
    const abort = new AbortController();
    current = abort;
    const { server, name } = await loadSettings();
    const client = createClient(BrowserService, hubTransport.create(server));
    await link({ state: "connecting", server, since: Date.now() });
    let error: string;

    try {
      const stream = client.attach(
        {
          browserId: await browserId(),
          name,
          userAgent: navigator.userAgent,
          extensionVersion: api.version(),
          services: [...announced],
        },
        { signal: abort.signal },
      );
      let since = 0;

      for await (const msg of stream) {
        if (msg.command.case === "ping") {
          since ||= Date.now();
          backoff = hubBackoff.firstMs;
          await link({ state: "connected", server, since, lastPing: Date.now() });
          continue;
        }

        if (msg.command.case === "rpcCall") {
          void serveCall(client, hubCalls, announced, msg.commandId, msg.command.value, server);
          continue;
        }

        if (msg.command.case === "rpcCancel") {
          cancelCall(msg.commandId, msg.command.value.reason);
          continue;
        }

        void answer(client, msg);
      }

      error = "the server closed the connection";
    } catch (e) {
      error = ConnectError.from(e).message;
    } finally {
      if (current === abort) current = undefined;
      // The hub dropped this link's calls; nothing more of them can reach it.
      cancelAll("the link to the hub closed");
    }

    if (abort.signal.aborted) return; // the settings changed, and a new attach has started
    await link({ state: "disconnected", server, since: Date.now(), error });
    retry = setTimeout(() => void attach(), backoff);
    backoff = Math.min(backoff * 2, hubBackoff.maxMs);
  }

  // One command from the hub, run by San Remote's own code (the same its websites' calls use).
  async function answer(client: Client<typeof BrowserService>, msg: AttachResponse): Promise<void> {
    const result = await carryOut(msg.commandId, msg.command, { path: "hub" });

    try {
      await client.reply({ commandId: msg.commandId, result });
    } catch (e) {
      console.warn("San Remote: reply failed", e);
    }
  }

  api.every(REATTACH_ALARM, REATTACH_EVERY_MINUTES, () => void attach());
  api.onLocalChange(["server", "name"], () => {
    current?.abort();
    current = undefined;
    backoff = hubBackoff.firstMs;
    void attach();
  });
  void attach();

  return { announced, attach };
}
