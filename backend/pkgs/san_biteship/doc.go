// Package san_biteship is a small client for Biteship's PUBLIC tracking — the one call that reads any resi, from
// any source, given the courier that carries it:
//
//	GET {base}/v1/trackings/{waybill_id}/couriers/{courier_code}
//
// It is the only code in this repo that talks to Biteship (an-orders-tracking-is-read-through-biteship,
// docs/business/shipment/context_decision.md). It knows nothing of orders, channels or the database: shipment_service
// decides when a lookup is worth paying for, and keeps the answer.
//
// What it does:
//   - [New] makes a [Client] from an API key; [WithBaseURL] points it at a fake server in a test, [WithHTTPClient]
//     swaps the transport (the default has a 10 s timeout).
//   - [Client.PublicTracking] makes ONE request and answers a [Tracking]: its latest [Status], its link, and its
//     history in the order Biteship sent it.
//   - Every failure is an error a caller can tell apart with errors.Is / errors.As: [ErrNoAPIKey] (nothing was sent),
//     [ErrUnauthorized], [ErrNotFound], and [*APIError] carrying Biteship's own HTTP status, code and message.
//
// What it never does: retry, start a goroutine, run a timer, cache, or log — the caller decides all of that, and
// nothing here can print the key.
//
// Out of scope: rates, orders, couriers, webhooks and Biteship's own tracking ids (GET /v1/trackings/:id).
package san_biteship
