# State — `packages/san_biteship`

Written for the next agent. Source: the owner's instruction (2026-12-02) *"can in pkgs we have san_biteship, and
implementing check tracking ?"*, recorded as
[an-orders-tracking-is-read-through-biteship](../../business/shipment/context_decision.md#an-orders-tracking-is-read-through-biteship)
(⚠ my-spec rows). A package of the ROOT module (like `san_config`) — no own repo, no own go.mod. Usage, errors and the
flow: [its README](../../../backend/pkgs/san_biteship/README.md).

## What exists

| | |
| --- | --- |
| [doc.go](../../../backend/pkgs/san_biteship/doc.go) | ✅ the package's purpose, what it never does (retry, goroutine, timer, cache, log), out of scope |
| [client.go](../../../backend/pkgs/san_biteship/client.go) | ✅ `New(apiKey, opts…)`, `WithBaseURL` (default `https://api.biteship.com`), `WithHTTPClient` (default 10 s timeout), `Configuration{APIKey env BITESHIP_API_KEY, BaseURL env BITESHIP_BASE_URL}` |
| [tracking.go](../../../backend/pkgs/san_biteship/tracking.go) | ✅ `(*Client).PublicTracking(ctx, waybillID, courierCode)` → GET `/v1/trackings/{waybill}/couriers/{courier}` (both path-escaped, `authorization: <key>`), one request; `Tracking{ID, WaybillID, CourierCode, Status, Link, History []Event}`, the history as sent; an unparsable `updated_at` is an error naming `history[i].updated_at` |
| [status.go](../../../backend/pkgs/san_biteship/status.go) | ✅ `type Status`, the 14 documented statuses (snake_case, as the JSON sends them), `ParseStatus` (camelCase, snake_case, any case), `Final()` = delivered, returned, cancelled, disposed; `Known()`, `Statuses()` |
| [errors.go](../../../backend/pkgs/san_biteship/errors.go) | ✅ `ErrNoAPIKey` (nothing sent), `ErrUnauthorized` (401/403 or a documented auth code), `ErrNotFound` (code 40003003 or 404), `*APIError{HTTPStatus, Code, Message}` for every refusal (a 200 `success:false` too) — the two named kinds unwrap from it |
| [client_test.go](../../../backend/pkgs/san_biteship/client_test.go) | ✅ httptest only — path escaping, the header, every status both spellings, history order kept, each error kind, ctx cancel, a client timeout, an empty key making no request. 12 mutants killed |
| [example_test.go](../../../backend/pkgs/san_biteship/example_test.go) | ✅ compiled examples, none run (no `// Output:`) |
| [README.md](../../../backend/pkgs/san_biteship/README.md) | ✅ usage, each export with a snippet, the errors table, a mermaid flow, testing, out of scope, notes on Biteship's docs |

Its one caller: shipment's `ShipmentTrackingGet` through the `shipment_v1.Tracker` seam
([rpc.md](../../services/shipment_service/rpc.md#shipmenttrackingget--a-resis-tracking-through-biteship)), built by
`shipment_v1.NewTracker` from the config's `biteship` in `cmd/app_development` and `cmd/shipment_service`.

## Built as a default, NOT decided

| point | default | why |
| --- | --- | --- |
| not found | `ErrNotFound` on Biteship code `40003003` (its 2022 reference: *Waybill not found — not activated or expired*) **or** HTTP 404 | today's tracking error table no longer lists 40003003 and no page names the HTTP status; 404 is the guess |
| `40003001` *Failed to retrieve tracking number*, `40003002` *Courier tracking not available* | plain `APIError` → shipment answers LOOKUP_FAILED | not "unknown waybill" in Biteship's words |
| status spelling | snake_case constants; camelCase parsed to the same | the status table writes `pickingUp`, the JSON example sends `picking_up` |
| auth codes | `40000001`, `4010100x`, `4030100x` also map to `ErrUnauthorized` | documented on the authentication page, under any HTTP status |
| the public endpoint's own page | gone from the current reference (`/docs/api/trackings/retrieve_public` 404s) | path from the error page + the 2022 reference |

## Next

- Backlog #229 — the screens (order pages, *Channel Pengiriman*'s code field): mock → the owner's accept → prototype → live.
- Restock / custom-shipment / return resis may call the same read later (the decision's *which records* row).
