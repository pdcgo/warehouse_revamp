package inventory_mutations

import (
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// The facts a refusal's sentence holds beyond the ids it names — counts, a status, a kind — set as a NamedError's Facts
// by the write that refuses, so the service's typed case carries them too (each-service-declares-its-refusals-as-one-error-oneof:
// *one message per error carrying its facts*). The sentence itself is unchanged.

// ReturnCountReason is which of a return count's sentences a refusal says (ErrReturnCount).
type ReturnCountReason int

const (
	ReturnNothingDrawn ReturnCountReason = iota + 1
	ReturnNotTaken
	ReturnCountedTwice
	ReturnUnitsDoNotAddUp
	ReturnNotAllPutAway
	ReturnOwnComesBackAsItself
	ReturnBorrowedComesBackMapped
	ReturnProductsUncounted
)

// ReturnCountFacts is a return's count refused against its take (ErrReturnCount): which sentence, and the units it
// compares.
type ReturnCountFacts struct {
	Reason ReturnCountReason
	// ReturnUnitsDoNotAddUp: the line's sound + broken + missing against what the take drew; ReturnNotAllPutAway: sound
	// against the units placed.
	Sound   int64
	Broken  int64
	Missing int64
	Drew    int64
	Placed  int64
	// ReturnProductsUncounted: the products the count names, of the products the take drew.
	Counted int64
	Taken   int64
}

// CountTakesMoreFacts is a count's finalize taking more units of a product than its batches hold
// (ErrCountTakesMoreThanHeld).
type CountTakesMoreFacts struct {
	Wanted    int64
	Available int64
}

// OrderFoundFacts is a found on a lost order refused against the order's take (ErrOrderFoundNotTaken,
// ErrOrderFoundMoreThanTaken).
type OrderFoundFacts struct {
	// The team whose batches the take drew the product from, and the found's own team — zero when the take never drew it.
	TakenFromTeamID uint64
	TeamID          uint64
	// The units of the product the order took, those earlier founds brought back, and the most this found may report.
	Took         int64
	AlreadyFound int64
	AtMost       int64
}

// ParcelSampleFacts is an undo refused because the parcel is not a requested sample (ErrNotARequestedParcelSample):
// the parcel as it is — or, when the parcel is one, the take it points at that is not its own sample.
type ParcelSampleFacts struct {
	ShipmentID    uint64
	Kind          models.CustomShipmentKind
	Status        models.CustomShipmentStatus
	TransactionID uint64
	TeamID        uint64
	WarehouseID   uint64
}
