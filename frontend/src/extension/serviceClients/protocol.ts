import { ScalarType } from "@bufbuild/protobuf";
import type { DescMethod, DescService } from "@bufbuild/protobuf";

// THE DEV COPY'S PAGE CLIENTS — one `window.<service>Client` per served service (`window.shopeeOrderServiceClient`),
// and what its two content scripts share (the-dev-copy-puts-serviceclient-in-the-page — the owner named the global:
// "name it window.shopeeOrderServiceClient"; docs/technical/frontend/san_warehouse_extension_decision.md):
//
//   page's MAIN world                                   extension's isolated world             service worker
//   shopeeOrderServiceClient.OrderInfo({ url }) ──post──▶ bridge.ts: a served RPC? fromJson ──port──▶ servedRoutes()
//     (pageClient.ts)                           ◀──post── toJson / { code, message }      ◀──────────
//
// Both sides talk through `window.postMessage` on the page's own window: a CALL carries CALL_SOURCE, an id, the
// service's full name, the RPC's name and the request as plain JSON; the ANSWER carries ANSWER_SOURCE, the same id, and
// the response as plain JSON or the Connect error's code name and message. Each side reads only messages whose
// `event.source` is that same window and whose shape is its own kind — a frame's or another extension's post, or the
// other side's, is not read.

/** The `source` of a call a page client posts. */
export const CALL_SOURCE = "san-warehouse-extension/service-client/call";
/** The `source` of the answer the bridge posts back. */
export const ANSWER_SOURCE = "san-warehouse-extension/service-client/answer";

export interface CallMessage {
  source: typeof CALL_SOURCE;
  id: string;
  /** The service's full name — `san_warehouse_extension.shopee.v1.ShopeeOrderService`. */
  service: string;
  /** The RPC's proto name — `OrderInfo`. */
  method: string;
  /** The request as plain JSON (proto JSON) — `{ url }`. */
  request: unknown;
}

/** What a failed call rejects with: the Connect code's name (`invalid_argument`) and the service's own message. */
export interface CallError {
  code: string;
  message: string;
}

export type AnswerMessage = { source: typeof ANSWER_SOURCE; id: string } & (
  | { ok: true; response: unknown }
  | { ok: false; error: CallError }
);

/** The page's window, as each side uses it — the real `window`, or a fake in a unit test. */
export interface PageWindow {
  readonly location: { readonly href: string; readonly origin: string };
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  postMessage(message: unknown, targetOrigin: string): void;
}

/** One callable RPC of a served service. */
export interface ServedMethod {
  /** The RPC's proto name — the method's name on its service's page client. */
  name: string;
  service: DescService;
  method: DescMethod;
  /** Its request has a string `url` field: called with no argument, it reads the page it is called on. */
  defaultsToPageUrl: boolean;
}

/** A served service's page client: its `window` global and its methods. */
export interface ServedClient {
  globalName: string;
  service: DescService;
  methods: ReadonlyMap<string, ServedMethod>;
}

/**
 * The page global of a served service, derived from its descriptor: its name in lowerCamel + "Client" —
 * ShopeeOrderService → `shopeeOrderServiceClient` (owner: "name it window.shopeeOrderServiceClient").
 */
export function clientGlobalName(service: DescService): string {
  return `${service.name.charAt(0).toLowerCase()}${service.name.slice(1)}Client`;
}

/** The bridge's key of one RPC: the service's full name and the RPC's proto name. */
export function methodKey(serviceTypeName: string, methodName: string): string {
  return `${serviceTypeName}/${methodName}`;
}

function hasUrlField(method: DescMethod): boolean {
  return method.input.fields.some(
    (field) => field.jsonName === "url" && field.fieldKind === "scalar" && field.scalar === ScalarType.STRING,
  );
}

/**
 * Every served service's page client, by its global name, with its unary RPCs by proto name. (The service worker's
 * port carries unary and server-streaming calls; the console clients make unary ones.) Two services whose global names
 * are the same would overwrite each other on `window`: refused, naming both.
 */
export function clientTable(services: readonly DescService[]): ReadonlyMap<string, ServedClient> {
  const table = new Map<string, ServedClient>();

  for (const service of services) {
    const globalName = clientGlobalName(service);
    const taken = table.get(globalName);

    if (taken !== undefined) {
      throw new Error(
        `page clients: ${service.typeName} and ${taken.service.typeName} would both be window.${globalName} — ` +
          "a served service's name must be unique",
      );
    }

    const methods = new Map<string, ServedMethod>();

    for (const method of service.methods) {
      if (method.methodKind === "unary") {
        methods.set(method.name, { name: method.name, service, method, defaultsToPageUrl: hasUrlField(method) });
      }
    }

    table.set(globalName, { globalName, service, methods });
  }

  return table;
}

/** Every served unary RPC by `methodKey` — what the bridge forwards, and nothing else. */
export function methodIndex(services: readonly DescService[]): ReadonlyMap<string, ServedMethod> {
  const index = new Map<string, ServedMethod>();

  for (const client of clientTable(services).values()) {
    for (const entry of client.methods.values()) {
      index.set(methodKey(client.service.typeName, entry.name), entry);
    }
  }

  return index;
}

function isRecord(data: unknown): data is Record<string, unknown> {
  return typeof data === "object" && data !== null;
}

/** A call a page client posted — the bridge reads nothing else. */
export function isCallMessage(data: unknown): data is CallMessage {
  return (
    isRecord(data) &&
    data.source === CALL_SOURCE &&
    typeof data.id === "string" &&
    data.id !== "" &&
    typeof data.service === "string" &&
    typeof data.method === "string" &&
    "request" in data
  );
}

/** An answer the bridge posted — the page clients read nothing else. */
export function isAnswerMessage(data: unknown): data is AnswerMessage {
  if (!isRecord(data) || data.source !== ANSWER_SOURCE || typeof data.id !== "string") {
    return false;
  }

  if (data.ok === true) {
    return "response" in data;
  }

  return (
    data.ok === false && isRecord(data.error) && typeof data.error.code === "string" && typeof data.error.message === "string"
  );
}
