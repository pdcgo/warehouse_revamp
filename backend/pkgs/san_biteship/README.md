# san_biteship

A small client for [Biteship](https://biteship.com)'s **public tracking** — the one call that reads any resi, from any
source, given the courier that carries it. It is the only code in this repo that talks to Biteship
([an-orders-tracking-is-read-through-biteship](../../../docs/business/shipment/context_decision.md#an-orders-tracking-is-read-through-biteship)).

```
GET https://api.biteship.com/v1/trackings/{waybill_id}/couriers/{courier_code}
authorization: <your API key>
```

It knows nothing of orders, channels or the database. **shipment_service** decides when a lookup is worth paying for
(one paid request each) and keeps the answer — see
[docs/services/shipment_service/rpc.md](../../../docs/services/shipment_service/rpc.md#shipmenttrackingget--a-resis-tracking-through-biteship).

> ⚠ **Never commit an API key** — this repository is public. Set `BITESHIP_API_KEY` in the environment, or put
> `biteship.api_key` in a gitignored config file. Tests and examples use fake keys against fake servers.

## Usage

```go
client := san_biteship.New(os.Getenv("BITESHIP_API_KEY"))

tracking, err := client.PublicTracking(ctx, "0123082100003094", "jne")
if err != nil {
    return err
}

fmt.Println(tracking.Status, tracking.Status.Final(), tracking.Link)
for _, e := range tracking.History { // in the order Biteship sent it
    fmt.Println(e.UpdatedAt, e.Status, e.Note)
}
```

## The exported API

### `New(apiKey string, opts ...Option) *Client`

Makes a client. An empty key is allowed: every call then answers `ErrNoAPIKey` and sends nothing.

```go
client := san_biteship.New(cfg.APIKey)
```

### `WithBaseURL(baseURL string) Option`

Points the client somewhere else — a fake server in a test, or the e2e backend's stand-in. Default
`https://api.biteship.com` (`DefaultBaseURL`); an empty value keeps it.

```go
client := san_biteship.New("biteship_test.fake", san_biteship.WithBaseURL(fake.URL))
```

### `WithHTTPClient(*http.Client) Option`

Swaps the transport. The default is a client with a **10 s** timeout (`DefaultTimeout`); nil keeps it.

```go
client := san_biteship.New(key, san_biteship.WithHTTPClient(&http.Client{Timeout: 5 * time.Second}))
```

### `(*Client).PublicTracking(ctx, waybillID, courierCode string) (*Tracking, error)`

ONE request. Both path parts are `url.PathEscape`d. The answer:

| field | from Biteship |
| --- | --- |
| `ID` | `id` |
| `WaybillID` | `waybill_id` |
| `CourierCode` | `courier.company` |
| `Status` | `status`, through `ParseStatus` |
| `Link` | `link` (`""` when null) |
| `History []Event` | `history[]` — `Status`, `Note`, `UpdatedAt` (RFC 3339) — **in the order sent**, never re-sorted |

An `updated_at` that is not an RFC 3339 time is an **error naming the field** (`history[2].updated_at`), never a zero
time.

### `Status`, `ParseStatus`, `Statuses`, `(Status) Final`, `(Status) Known`

`Status` is Biteship's word in the snake_case its JSON carries. Biteship's
[status table](https://biteship.com/en/docs/api/trackings/status) writes the same words in camelCase; `ParseStatus`
reads both (and any case) to one value.

| constant | value | final |
| --- | --- | --- |
| `StatusConfirmed` | `confirmed` | |
| `StatusAllocated` | `allocated` | |
| `StatusPickingUp` | `picking_up` | |
| `StatusPicked` | `picked` | |
| `StatusInTransit` | `in_transit` | |
| `StatusDroppingOff` | `dropping_off` | |
| `StatusReturnInTransit` | `return_in_transit` | |
| `StatusOnHold` | `on_hold` | |
| `StatusDelivered` | `delivered` | ✓ |
| `StatusRejected` | `rejected` | |
| `StatusCourierNotFound` | `courier_not_found` | |
| `StatusReturned` | `returned` | ✓ |
| `StatusCancelled` | `cancelled` | ✓ |
| `StatusDisposed` | `disposed` | ✓ |

```go
if san_biteship.ParseStatus("droppingOff").Final() { /* never */ }
```

A word Biteship adds later is kept as sent (lower-cased): it is a `Status`, just not `Known()`.

### `Configuration`

How an app's config carries it — `api_key` (env `BITESHIP_API_KEY`) and `base_url` (env `BITESHIP_BASE_URL`), loaded
by [san_config](../san_config/) like every other nested setting.

```go
type Config struct {
    Biteship san_biteship.Configuration `yaml:"biteship"`
}
```

## Errors

Tell them apart with `errors.Is` / `errors.As`:

| error | when | a request sent? |
| --- | --- | --- |
| `ErrNoAPIKey` | the client has no key (or is nil) | **no** |
| `ErrUnauthorized` | HTTP 401 / 403, or a documented authentication code (`40000001`, `4010100x`, `4030100x`) | yes |
| `ErrNotFound` | Biteship's tracking code `40003003` (*Waybill not found — not activated or expired*), or HTTP 404 | yes |
| `*APIError{HTTPStatus, Code, Message}` | any other non-2xx, or a 2xx body with `"success": false` | yes |
| ctx's error (`context.Canceled`, `DeadlineExceeded`) | ctx ended first | started |

`ErrUnauthorized` and `ErrNotFound` also arrive **as** an `*APIError`, so `errors.As` always reaches Biteship's own
code and message. A body that is not JSON under a 2xx is a plain decode error.

```go
var apiErr *san_biteship.APIError
switch {
case errors.Is(err, san_biteship.ErrNotFound):   // not on Biteship (yet)
case errors.As(err, &apiErr):                     // apiErr.Code, apiErr.Message
}
```

No error text ever carries the key.

## The flow

```mermaid
flowchart TD
  C["PublicTracking(ctx, resi, courier)"] --> K{"a key?"}
  K -->|"no"| E0["ErrNoAPIKey - nothing sent"]
  K -->|"yes"| G["GET /v1/trackings/resi/couriers/courier"]
  G --> S{"HTTP status"}
  S -->|"401 or 403"| E1["ErrUnauthorized"]
  S -->|"404, or code 40003003"| E2["ErrNotFound"]
  S -->|"other non-2xx"| E3["APIError"]
  S -->|"2xx"| B{"success false?"}
  B -->|"yes"| E3
  B -->|"no"| T["Tracking: status, link, history as sent"]
```

## What it never does

No retry, no goroutine, no timer, no cache, no logging — the caller decides all of that. One `Client` holds no state
between calls and is safe to share.

## Testing

```sh
go test ./backend/pkgs/san_biteship/
```

Every test runs against an `httptest` server — **no test calls Biteship**: the path escaping, the `authorization`
header, every status (both spellings), the history kept as sent, each error kind, a cancelled ctx, and an empty key
making no request. `example_test.go` compiles each example but runs none (they have no `// Output:`).

## Out of scope

Rates, orders, couriers, webhooks, and Biteship's own tracking ids (`GET /v1/trackings/:id`, for orders booked through
Biteship).

## Notes on Biteship's docs (2026-12-02)

- The public endpoint's own page is gone from the current reference; the path is the one its tracking error page and its
  2022 API reference give, with the same answer as `GET /v1/trackings/:id`.
- `40003003` (*waybill not found*) is from the 2022 reference; today's tracking error table lists `40003001` (*Failed to
  retrieve tracking number*) and `40003002` (*Courier tracking not available*), which stay plain `APIError`s. No page
  names the HTTP status a not-found comes with, so 404 is mapped too.
