import { fromJson, toJson } from "@bufbuild/protobuf";
import type { DescService, JsonValue, Message } from "@bufbuild/protobuf";
import { Code, ConnectError, createClient } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import { codeToString } from "@connectrpc/connect/protocol-connect";

import { ANSWER_SOURCE, isCallMessage, methodIndex, methodKey } from "./protocol";
import type { AnswerMessage, CallError, PageWindow, ServedMethod } from "./protocol";

// THE BRIDGE — the dev copy's ISOLATED-world content script (entries/content/serviceClientsBridge.ts) on the pages that
// carry the page clients (`window.shopeeOrderServiceClient`). The page's MAIN world cannot reach the extension; this
// script can: it reads each call a page client posts (serviceClients/pageClient.ts), calls the service worker over the
// extension's own port (`createServiceWorkerTransport()` + `createClient` — the package's content-script path; the
// worker admits the extension's own content scripts) and posts the answer back under the same id.
//
//   a message from another window (a frame), or not a call's shape  → not read, no answer
//   a service + method that is no served RPC                        → unimplemented, NEVER a call
//   a request that is not the RPC's request in proto JSON           → invalid_argument, never a call
//   the call                                                        → the response as proto JSON, or the Connect
//                                                                     error's code name + the service's message
//
// It calls no `chrome.*` itself: the transport is handed in (the package's, over chrome.runtime ports, in the content
// script; `createRouterTransport` over the routes in a unit test).

export interface BridgeOptions {
  win: PageWindow;
  transport: Transport;
  services: readonly DescService[];
}

type AnswerBody = { ok: true; response: unknown } | { ok: false; error: CallError };

/** Starts answering the page's calls. Returns the stop. */
export function startBridge(options: BridgeOptions): () => void {
  const { win, transport, services } = options;
  const index = methodIndex(services);

  const onMessage = (event: MessageEvent) => {
    if (event.source !== win || !isCallMessage(event.data)) {
      return;
    }

    const { id, service, method, request } = event.data;

    void answer(index, transport, service, method, request).then((body) => {
      const message: AnswerMessage = { source: ANSWER_SOURCE, id, ...body };

      win.postMessage(message, win.location.origin);
    });
  };

  win.addEventListener("message", onMessage);

  return () => win.removeEventListener("message", onMessage);
}

async function answer(
  index: ReadonlyMap<string, ServedMethod>,
  transport: Transport,
  service: string,
  method: string,
  request: unknown,
): Promise<AnswerBody> {
  const entry = index.get(methodKey(service, method));

  if (entry === undefined) {
    const served = [...index.values()].map((e) => `${e.service.typeName}.${e.name}`).join(", ");

    return refused(new ConnectError(`no served RPC ${service}.${method} (served: ${served})`, Code.Unimplemented));
  }

  let input: Message;

  try {
    input = fromJson(entry.method.input, request as JsonValue);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return refused(new ConnectError(`${entry.name}: the request is not a ${entry.method.input.name} in JSON — ${reason}`, Code.InvalidArgument));
  }

  try {
    // createClient names each method by its local name (`orderInfo`); the index holds that method's descriptor.
    const client = createClient(entry.service, transport) as unknown as Record<string, (input: Message) => Promise<Message>>;
    const output = await client[entry.method.localName](input);

    return { ok: true, response: toJson(entry.method.output, output) };
  } catch (error) {
    return refused(ConnectError.from(error));
  }
}

function refused(error: ConnectError): AnswerBody {
  return { ok: false, error: { code: codeToString(error.code), message: error.rawMessage } };
}
