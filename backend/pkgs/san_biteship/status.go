package san_biteship

import (
	"strings"
	"unicode"
)

// Status is a tracking status as Biteship defines it (https://biteship.com/en/docs/api/trackings/status), in the
// snake_case form its JSON carries (`picking_up`, `dropping_off`). Biteship's status TABLE writes the same words in
// camelCase (`pickingUp`); either form parses to the same Status. A word Biteship adds later is kept as it is sent,
// lower-cased — it is still a Status, just not one of the constants below.
type Status string

// Every tracking status Biteship lists.
const (
	// StatusConfirmed — the order is confirmed; the nearest driver is being found.
	StatusConfirmed Status = "confirmed"
	// StatusAllocated — a courier is allocated and waiting to pick up.
	StatusAllocated Status = "allocated"
	// StatusPickingUp — the courier is on the way to pick the item up.
	StatusPickingUp Status = "picking_up"
	// StatusPicked — the item is picked up and ready to ship.
	StatusPicked Status = "picked"
	// StatusInTransit — the item is on the way to the destination.
	StatusInTransit Status = "in_transit"
	// StatusDroppingOff — the item is on the way to the customer.
	StatusDroppingOff Status = "dropping_off"
	// StatusReturnInTransit — the parcel is on the way back to the origin.
	StatusReturnInTransit Status = "return_in_transit"
	// StatusOnHold — the shipment is held until an issue is resolved.
	StatusOnHold Status = "on_hold"
	// StatusDelivered — the item was delivered. Final.
	StatusDelivered Status = "delivered"
	// StatusRejected — the shipment was rejected; Biteship says to contact it.
	StatusRejected Status = "rejected"
	// StatusCourierNotFound — cancelled because no courier was available.
	StatusCourierNotFound Status = "courier_not_found"
	// StatusReturned — the parcel was returned to the origin. Final.
	StatusReturned Status = "returned"
	// StatusCancelled — the order was cancelled. Final.
	StatusCancelled Status = "cancelled"
	// StatusDisposed — the parcel was disposed of. Final.
	StatusDisposed Status = "disposed"
)

// Statuses lists every status Biteship documents, in its own table's order.
func Statuses() []Status {
	return []Status{
		StatusConfirmed,
		StatusAllocated,
		StatusPickingUp,
		StatusPicked,
		StatusInTransit,
		StatusDroppingOff,
		StatusReturnInTransit,
		StatusOnHold,
		StatusDelivered,
		StatusRejected,
		StatusCourierNotFound,
		StatusReturned,
		StatusCancelled,
		StatusDisposed,
	}
}

// Final reports whether the parcel's journey is over — delivered, returned, cancelled or disposed — so a later
// lookup cannot change the answer and a caller need not pay for one.
func (s Status) Final() bool {
	switch s {
	case StatusDelivered, StatusReturned, StatusCancelled, StatusDisposed:
		return true
	}

	return false
}

// Known reports whether s is one of the statuses Biteship documents.
func (s Status) Known() bool {
	for _, k := range Statuses() {
		if s == k {
			return true
		}
	}

	return false
}

// ParseStatus reads a status word as Biteship sends it: trimmed, camelCase turned into snake_case, lower-cased —
// `pickingUp`, `picking_up` and `PICKING_UP` are all [StatusPickingUp].
func ParseStatus(raw string) Status {
	raw = strings.TrimSpace(raw)

	var b strings.Builder

	runes := []rune(raw)
	for i, r := range runes {
		if unicode.IsUpper(r) && i > 0 && unicode.IsLower(runes[i-1]) {
			b.WriteRune('_')
		}

		b.WriteRune(unicode.ToLower(r))
	}

	return Status(b.String())
}
