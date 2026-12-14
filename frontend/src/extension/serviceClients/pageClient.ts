import type { DescService } from "@bufbuild/protobuf";

import { CALL_SOURCE, clientTable, isAnswerMessage } from "./protocol";
import type { CallError, CallMessage, PageWindow } from "./protocol";

// THE PAGE CLIENTS — one `window.<service>Client` per served service, made by the dev copy's MAIN-world content script
// (entries/content/serviceClientsMain.ts) on Seller Centre and localhost pages, for debugging from that page's DevTools
// console (owner: "inject to window page … so i have debug ability when something wrong" — "name it
// window.shopeeOrderServiceClient"):
//
//   await shopeeOrderServiceClient.OrderInfo()          // this page's address — { url: location.href }
//   await shopeeOrderServiceClient.OrderInfo({ url: "https://seller.shopee.co.id/portal/sale/order/123" })
//
// Each served service (services/served.ts) gets its own global, named from its descriptor (`clientGlobalName`), with
// one async method per unary RPC named by the RPC's proto name. A call posts the request to the page's window for the
// bridge (serviceClients/bridge.ts) and resolves with the answer's plain JSON, or rejects with an `Error` whose `code`
// is the Connect code's name (`invalid_argument`) and whose `message` is the service's. Each call logs ONE collapsed
// console group, `[shopeeOrderServiceClient] OrderInfo — 812 ms`, holding the request and the answer or the error.

/** One RPC on a page client: the request as plain JSON in (none = the RPC's default), the answer's plain JSON out. */
export type RpcMethod = (request?: unknown) => Promise<unknown>;

/** A served service's page client — its RPCs by proto name. */
export type ServiceClient = Readonly<Record<string, RpcMethod>>;

/** The console calls a call's log uses — `console`, or a recorder in a unit test. */
export type CallLog = Pick<Console, "groupCollapsed" | "groupEnd" | "log" | "error">;

export interface PageClientOptions {
  win: PageWindow;
  services: readonly DescService[];
  log?: CallLog;
  /** Milliseconds, for the time a call took. */
  now?: () => number;
}

/** The error a failed call rejects with. */
export class ServiceClientError extends Error {
  readonly code: string;

  constructor(error: CallError) {
    super(error.message);
    this.name = "ServiceClientError";
    this.code = error.code;
  }
}

/** Every served service's page client, by its global name — the entry puts each on `window`. */
export function createServiceClients(options: PageClientOptions): Record<string, ServiceClient> {
  const { win, services, log = console, now = () => performance.now() } = options;
  const waiting = new Map<string, { resolve: (response: unknown) => void; reject: (error: Error) => void }>();
  let calls = 0;

  win.addEventListener("message", (event) => {
    if (event.source !== win || !isAnswerMessage(event.data)) {
      return;
    }

    const answer = event.data;
    const call = waiting.get(answer.id);

    if (call === undefined) {
      return;
    }

    waiting.delete(answer.id);

    if (answer.ok) {
      call.resolve(answer.response);
    } else {
      call.reject(new ServiceClientError(answer.error));
    }
  });

  const post = (service: string, method: string, request: unknown) =>
    new Promise<unknown>((resolve, reject) => {
      calls += 1;
      const id = `${calls}`;
      const message: CallMessage = { source: CALL_SOURCE, id, service, method, request };

      waiting.set(id, { resolve, reject });

      try {
        win.postMessage(message, win.location.origin);
      } catch (error) {
        // A request the browser cannot copy (a function, a DOM node) never leaves the page.
        waiting.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });

  const clients: Record<string, ServiceClient> = {};

  for (const client of clientTable(services).values()) {
    const rpcs: Record<string, RpcMethod> = {};

    for (const entry of client.methods.values()) {
      rpcs[entry.name] = async (request?: unknown) => {
        const sent = request !== undefined ? request : entry.defaultsToPageUrl ? { url: win.location.href } : {};
        const started = now();
        let outcome: { ok: true; response: unknown } | { ok: false; error: unknown };

        try {
          outcome = { ok: true, response: await post(client.service.typeName, entry.name, sent) };
        } catch (error) {
          outcome = { ok: false, error };
        }

        log.groupCollapsed(`[${client.globalName}] ${entry.name} — ${Math.round(now() - started)} ms`);
        log.log("request", sent);

        if (outcome.ok) {
          log.log("answer", outcome.response);
        } else {
          log.error("error", outcome.error);
        }

        log.groupEnd();

        if (!outcome.ok) {
          throw outcome.error;
        }

        return outcome.response;
      };
    }

    clients[client.globalName] = rpcs;
  }

  return clients;
}
