package inventory_v1

import (
	"errors"
	"fmt"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/types/known/timestamppb"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// HOW inventory_service REFUSES — one helper per InventoryServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.inventory.<case>`.
// A refusal sent any other way fails san_refusal's guard test.
//
// A helper takes the SENTENCE the refusal sent before — the sentinel, or the error as it came up, wrapped words and all —
// so the message stays byte for byte what it was and errors.Is still answers through the Connect error. What the
// sentence names by id rides beside it as an inventory_mutations.NamedError (namedOf), so the case carries it too.

var (
	errBatchMissing            = errors.New("batch not found")
	errDeliveryMissing         = errors.New("delivery not found")
	errRevalueReasonMissing    = errors.New("a price correction needs a reason")
	errRevalueReasonTooLong    = errors.New("the reason is at most 200 characters")
	errRevaluePriceNotPositive = errors.New("the new unit price must be above Rp 0")
	errRackCodeTaken           = errors.New("a rack with this code already exists in this warehouse")
	errReturnShelved           = errors.New("this order's return is already on the shelf")
)

func refuse(code connect.Code, sentence error, err *inventoryv1.InventoryServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// namedOf is what a refusal's sentence names by id (inventory_mutations.NamedError) — zero when it names nothing.
func namedOf(err error) inventory_mutations.NamedError {
	var named *inventory_mutations.NamedError
	if errors.As(err, &named) {
		return *named
	}

	return inventory_mutations.NamedError{}
}

// withFacts is a sentence with the facts its words hold beside it — the case's own message, those fields filled — for
// the case's helper to read back (caseFacts). The sentence is unchanged.
func withFacts(sentence error, facts any) error {
	return &inventory_mutations.NamedError{Err: sentence, Facts: facts}
}

// factsOf is the facts of type T a refusal's sentence carries (a NamedError's Facts, at any depth — an outer one may
// name the ids and an inner one hold the facts) — T's zero value when it carries none.
func factsOf[T any](err error) T {
	for {
		var named *inventory_mutations.NamedError
		if !errors.As(err, &named) {
			var zero T

			return zero
		}

		facts, ok := named.Facts.(T)
		if ok {
			return facts
		}

		err = named.Err
	}
}

// caseFacts is the case's message an inventory_v1 origin filled with its facts (withFacts) — an empty one when the
// sentence carries none.
func caseFacts[M any](err error) *M {
	facts := factsOf[*M](err)
	if facts == nil {
		return new(M)
	}

	return facts
}

// returnCountReasons is each return-count sentence's reason on the wire.
var returnCountReasons = map[inventory_mutations.ReturnCountReason]inventoryv1.ReturnCountMismatchReason{
	inventory_mutations.ReturnNothingDrawn:            inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_NOTHING_DRAWN,
	inventory_mutations.ReturnNotTaken:                inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_NOT_TAKEN,
	inventory_mutations.ReturnCountedTwice:            inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_COUNTED_TWICE,
	inventory_mutations.ReturnUnitsDoNotAddUp:         inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_UNITS_DO_NOT_ADD_UP,
	inventory_mutations.ReturnNotAllPutAway:           inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_NOT_ALL_PUT_AWAY,
	inventory_mutations.ReturnOwnComesBackAsItself:    inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_OWN_COMES_BACK_AS_ITSELF,
	inventory_mutations.ReturnBorrowedComesBackMapped: inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_BORROWED_COMES_BACK_MAPPED,
	inventory_mutations.ReturnProductsUncounted:       inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_PRODUCTS_UNCOUNTED,
}

// at is a refusal's when, nil when it was not read.
func at(t time.Time) *timestamppb.Timestamp {
	if t.IsZero() {
		return nil
	}

	return timestamppb.New(t)
}

// ── the count lock — a stock count holds the units (a-lock-stops-sales-and-cancels-too) ──
//
// The starter's name is filled into the ledger's error after the refusal (count_lock_names.go), so these read it from
// the error when they are called: CountRefusalNames calls countedRefusal again once the names are in. started_by is
// the name — empty when it could not be read (the message then says `user #<id>`) — and started_by_id the user.

func stockOnOpname(counted *inventory_ledgers.CountedError) error {
	return refuse(connect.CodeFailedPrecondition, counted, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_StockOnOpname{
			StockOnOpname: &inventoryv1.StockOnOpnameError{
				ProductId:         counted.ProductID,
				ProductName:       counted.ProductName,
				RackCode:          counted.PlacementCode,
				CountingSessionId: counted.SessionID,
				StartedBy:         counted.StartedByName,
				StartedAt:         at(counted.StartedAt),
				StartedById:       counted.StartedByID,
			},
		},
	})
}

func rackOnOpname(rack *inventory_ledgers.RackCountedError) error {
	return refuse(connect.CodeFailedPrecondition, rack, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RackOnOpname{
			RackOnOpname: &inventoryv1.RackOnOpnameError{
				RackCode:          rack.PlacementCode,
				CountingSessionId: rack.SessionID,
				StartedBy:         rack.StartedByName,
				StartedAt:         at(rack.StartedAt),
				StartedById:       rack.StartedByID,
			},
		},
	})
}

func linesOnOpname(counted *inventory_mutations.CountedLinesError) error {
	lines := make([]*inventoryv1.LineOnOpname, 0, len(counted.Lines))
	for _, l := range counted.Lines {
		lines = append(lines, &inventoryv1.LineOnOpname{
			ProductId:         l.ProductID,
			ProductName:       l.Lock.ProductName,
			Wanted:            l.Wanted,
			Free:              l.Free,
			RackCode:          l.Lock.PlacementCode,
			CountingSessionId: l.Lock.SessionID,
			StartedBy:         l.Lock.StartedByName,
			StartedAt:         at(l.Lock.StartedAt),
			StartedById:       l.Lock.StartedByID,
		})
	}

	return refuse(connect.CodeFailedPrecondition, counted, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_LinesOnOpname{LinesOnOpname: &inventoryv1.LinesOnOpnameError{Lines: lines}},
	})
}

// opnameActiveExists is a second count of a warehouse: the active count named when it was read (nil when not), and
// who started it — the name, empty when it could not be read (the sentence then says the user id).
func opnameActiveExists(sentence error, active *models.OpnameSession, startedBy string) error {
	out := &inventoryv1.OpnameActiveExistsError{}
	if active != nil {
		out = &inventoryv1.OpnameActiveExistsError{
			CountingSessionId: active.ID,
			StartedBy:         startedBy,
			StartedAt:         at(active.CreatedAt),
			StartedById:       active.CreatedByID,
		}
	}

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameActiveExists{OpnameActiveExists: out},
	})
}

// ── the order's take ──

// orderTransactionRefused is the one error a refused take returns, carrying its reason and the lines it names
// (a-refusal-names-its-reason-and-every-line): AlreadyExists for KEY_USED, FailedPrecondition otherwise.
func orderTransactionRefused(
	code connect.Code,
	reason inventoryv1.OrderTransactionRefusalReason,
	lines []*inventoryv1.OrderTransactionRefusedLine,
) error {
	return orderTransactionRefusedBecause(code, reason, lines, nil)
}

// orderTransactionRefusedBecause is orderTransactionRefused whose message also carries why, in words — the count
// holding a line, who started it and when.
func orderTransactionRefusedBecause(
	code connect.Code,
	reason inventoryv1.OrderTransactionRefusalReason,
	lines []*inventoryv1.OrderTransactionRefusedLine,
	why error,
) error {
	msg := fmt.Errorf("order transaction refused: %s", reason.String())
	if why != nil {
		msg = fmt.Errorf("order transaction refused: %s — %w", reason.String(), why)
	}

	return refuse(code, msg, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OrderTransactionRefused{
			OrderTransactionRefused: &inventoryv1.OrderTransactionRefusedError{Reason: reason, Lines: lines},
		},
	})
}

// ── short stock ──

// notEnoughStock is an adjust or a count wanting more of a product than its batches hold.
func notEnoughStock(short *inventory_ledgers.NotEnoughStockError) error {
	sentence := fmt.Errorf("product %d: %d wanted, %d held", short.ProductID, short.Wanted, short.Available)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_NotEnoughStock{
			NotEnoughStock: &inventoryv1.NotEnoughStockError{
				ProductId: short.ProductID, Wanted: short.Wanted, Available: short.Available,
			},
		},
	})
}

// rackShort is a move wanting more of a product than the rack holds (a-shelf-never-goes-below-zero).
func rackShort(short *inventory_ledgers.NotEnoughStockError) error {
	sentence := fmt.Errorf("product %d: %d wanted, the rack holds %d", short.ProductID, short.Wanted, short.Available)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RackShort{
			RackShort: &inventoryv1.RackShortError{ProductId: short.ProductID, Wanted: short.Wanted, Available: short.Available},
		},
	})
}

// shortLines is every short line of a take, in the words and the shape both of its refusals use.
func shortLines(lead string, short *inventory_mutations.ShortLinesError) (string, []*inventoryv1.ShortLine) {
	msg := lead
	lines := make([]*inventoryv1.ShortLine, 0, len(short.Lines))

	for _, line := range short.Lines {
		msg += fmt.Sprintf(" product %d wants %d, holds %d;", line.ProductID, line.Wanted, line.Available)
		lines = append(lines, &inventoryv1.ShortLine{ProductId: line.ProductID, Wanted: line.Wanted, Available: line.Available})
	}

	return msg, lines
}

// transferShort is too few at the sending warehouse — every short line named (a-transfer-takes-from-the-sender-at-create).
func transferShort(short *inventory_mutations.ShortLinesError) error {
	msg, lines := shortLines("not enough stock at the sending warehouse:", short)
	sentence := errors.New(msg)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferShort{TransferShort: &inventoryv1.TransferShortError{Lines: lines}},
	})
}

// customShipmentShort is too few in the warehouse for a sample — every short line named, as a transfer's out-leg.
func customShipmentShort(short *inventory_mutations.ShortLinesError) error {
	msg, lines := shortLines("not enough stock in the warehouse:", short)
	sentence := errors.New(msg)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentShort{
			CustomShipmentShort: &inventoryv1.CustomShipmentShortError{Lines: lines},
		},
	})
}

// reshipShort is a reship sending more of a restock line than its broken units left — every line over named.
func reshipShort(reship *ReshipShortError) error {
	lines := make([]*inventoryv1.ReshipShortLine, 0, len(reship.Lines))
	for _, l := range reship.Lines {
		lines = append(lines, &inventoryv1.ReshipShortLine{
			RestockItemId: l.RestockItemID,
			ProductId:     l.ProductID,
			Wanted:        l.Wanted,
			Broken:        l.Broken,
			AlreadySent:   l.AlreadySent,
			NotFound:      l.NotFound,
		})
	}

	return refuse(connect.CodeFailedPrecondition, reship, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ReshipShort{ReshipShort: &inventoryv1.ReshipShortError{Lines: lines}},
	})
}

// ── a found's order and product ──

func foundNeverStockedHere(never *neverStockedHereError) error {
	return refuse(connect.CodeFailedPrecondition, never, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundNeverStockedHere{
			FoundNeverStockedHere: &inventoryv1.FoundNeverStockedHereError{
				ProductId: never.productID, ProductName: never.product, TeamId: never.teamID,
			},
		},
	})
}

func foundOrderNotLost(notLost *foundOrderNotLostError) error {
	return refuse(connect.CodeFailedPrecondition, notLost, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundOrderNotLost{
			FoundOrderNotLost: &inventoryv1.FoundOrderNotLostError{OrderId: notLost.orderID, OrderStatus: notLost.status},
		},
	})
}

func foundOrderOtherTeam(other *foundOrderTeamError) error {
	return refuse(connect.CodeFailedPrecondition, other, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundOrderOtherTeam{
			FoundOrderOtherTeam: &inventoryv1.FoundOrderOtherTeamError{
				OrderId:       other.orderID,
				OrderTeamId:   other.orderTeamID,
				ProductName:   other.product,
				ProductTeamId: other.productTeamID,
			},
		},
	})
}

// ── a restock's resi or Order ID held by another restock ──

// restockReferenceInUse is a create or an ongoing edit refused because a reference is on another restock of the team
// (a-reference-in-use-stops-the-restock-form): one entry per reference held.
func restockReferenceInUse(sentence error, held []*inventoryv1.RestockReferenceHeld) error {
	return refuse(connect.CodeAlreadyExists, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockReferenceInUse{
			RestockReferenceInUse: &inventoryv1.RestockReferenceInUseError{Held: held},
		},
	})
}

// ── the order's take and its release (order_transaction.proto) ──

func orderLineTwice(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OrderLineTwice{
			OrderLineTwice: &inventoryv1.OrderLineTwiceError{},
		},
	})
}

func orderTransactionNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OrderTransactionNotFound{
			OrderTransactionNotFound: &inventoryv1.OrderTransactionNotFoundError{},
		},
	})
}

// ── the order's return (OrderTransactionReturn) ──

func returnTakeNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ReturnTakeNotFound{
			ReturnTakeNotFound: &inventoryv1.ReturnTakeNotFoundError{},
		},
	})
}

func returnCountMismatch(sentence error) error {
	named := namedOf(sentence)
	facts := factsOf[inventory_mutations.ReturnCountFacts](sentence)

	out := &inventoryv1.ReturnCountMismatchError{
		ProductId: named.ProductID,
		Reason:    returnCountReasons[facts.Reason],
		Sound:     facts.Sound,
		Broken:    facts.Broken,
		Missing:   facts.Missing,
		Drew:      facts.Drew,
		Placed:    facts.Placed,
		Counted:   facts.Counted,
		Taken:     facts.Taken,
	}

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ReturnCountMismatch{ReturnCountMismatch: out},
	})
}

func returnAlreadyShelved(sentence error) error {
	return refuse(connect.CodeAlreadyExists, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ReturnAlreadyShelved{
			ReturnAlreadyShelved: &inventoryv1.ReturnAlreadyShelvedError{},
		},
	})
}

// ── racks and moves ──

func rackNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RackNotFound{
			RackNotFound: &inventoryv1.RackNotFoundError{},
		},
	})
}

func rackCodeTaken(sentence error) error {
	return refuse(connect.CodeAlreadyExists, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RackCodeTaken{
			RackCodeTaken: &inventoryv1.RackCodeTakenError{},
		},
	})
}

func rackHoldsStock(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RackHoldsStock{
			RackHoldsStock: &inventoryv1.RackHoldsStockError{},
		},
	})
}

func moveToItself(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MoveToItself{
			MoveToItself: &inventoryv1.MoveToItselfError{},
		},
	})
}

func moveLineTwice(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MoveLineTwice{
			MoveLineTwice: &inventoryv1.MoveLineTwiceError{},
		},
	})
}

func notOnTheRack(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_NotOnTheRack{
			NotOnTheRack: &inventoryv1.NotOnTheRackError{ProductId: named.ProductID},
		},
	})
}

// ── stock adjustments ──

func adjustNoRack(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_AdjustNoRack{
			AdjustNoRack: &inventoryv1.AdjustNoRackError{},
		},
	})
}

func adjustUnplaced(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_AdjustUnplaced{
			AdjustUnplaced: &inventoryv1.AdjustUnplacedError{},
		},
	})
}

func adjustFound(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_AdjustFound{
			AdjustFound: &inventoryv1.AdjustFoundError{},
		},
	})
}

func adjustBatchArgs(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_AdjustBatchArgs{
			AdjustBatchArgs: &inventoryv1.AdjustBatchArgsError{},
		},
	})
}

func batchNotHere(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_BatchNotHere{
			BatchNotHere: &inventoryv1.BatchNotHereError{},
		},
	})
}

func neverStockedHere(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_NeverStockedHere{
			NeverStockedHere: &inventoryv1.NeverStockedHereError{ProductId: named.ProductID},
		},
	})
}

func countTakesMoreThanHeld(sentence error) error {
	named := namedOf(sentence)
	facts := factsOf[inventory_mutations.CountTakesMoreFacts](sentence)

	out := &inventoryv1.CountTakesMoreThanHeldError{
		ProductId: named.ProductID,
		Wanted:    facts.Wanted,
		Available: facts.Available,
	}

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountTakesMoreThanHeld{CountTakesMoreThanHeld: out},
	})
}

// ── batches and their price ──

func batchNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_BatchNotFound{
			BatchNotFound: &inventoryv1.BatchNotFoundError{},
		},
	})
}

func deliveryNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_DeliveryNotFound{
			DeliveryNotFound: &inventoryv1.DeliveryNotFoundError{},
		},
	})
}

func revalueReasonMissing(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RevalueReasonMissing{
			RevalueReasonMissing: &inventoryv1.RevalueReasonMissingError{},
		},
	})
}

func reasonTooLong(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ReasonTooLong{
			ReasonTooLong: &inventoryv1.ReasonTooLongError{},
		},
	})
}

func revaluePriceNotPositive(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RevaluePriceNotPositive{
			RevaluePriceNotPositive: &inventoryv1.RevaluePriceNotPositiveError{},
		},
	})
}

func revalueNoUnits(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RevalueNoUnits{
			RevalueNoUnits: &inventoryv1.RevalueNoUnitsError{},
		},
	})
}

// revaluePriceMoved is a stale form: the case carries the batch and its unit price now, read under the batch's lock
// (inventory_mutations.RevalueRefusal) — zero when the sentence carries no refusal of the write.
func revaluePriceMoved(sentence error) error {
	out := &inventoryv1.RevaluePriceMovedError{}

	var refusal *inventory_mutations.RevalueRefusal
	if errors.As(sentence, &refusal) {
		out.BatchId = refusal.BatchID
		out.PriceUnit = refusal.PriceUnit
	}

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RevaluePriceMoved{RevaluePriceMoved: out},
	})
}

func revalueSamePrice(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RevalueSamePrice{
			RevalueSamePrice: &inventoryv1.RevalueSamePriceError{},
		},
	})
}

// ── found requests (a found stock-in) ──

func foundNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundNotFound{
			FoundNotFound: &inventoryv1.FoundNotFoundError{},
		},
	})
}

func foundArgs(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundArgs{
			FoundArgs: &inventoryv1.FoundArgsError{},
		},
	})
}

func foundNotWaiting(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundNotWaiting{
			FoundNotWaiting: &inventoryv1.FoundNotWaitingError{},
		},
	})
}

func foundOwnReport(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundOwnReport{
			FoundOwnReport: &inventoryv1.FoundOwnReportError{},
		},
	})
}

func foundReasonMissing(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundReasonMissing{
			FoundReasonMissing: &inventoryv1.FoundReasonMissingError{},
		},
	})
}

func foundProductNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundProductNotFound{
			FoundProductNotFound: &inventoryv1.FoundProductNotFoundError{},
		},
	})
}

func foundRackGone(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundRackGone{
			FoundRackGone: &inventoryv1.FoundRackGoneError{},
		},
	})
}

func foundNoPrice(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundNoPrice{
			FoundNoPrice: &inventoryv1.FoundNoPriceError{},
		},
	})
}

func foundOrderNoTake(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundOrderNoTake{
			FoundOrderNoTake: &inventoryv1.FoundOrderNoTakeError{OrderId: named.OrderID},
		},
	})
}

func foundOrderNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_FoundOrderNotFound{
			FoundOrderNotFound: &inventoryv1.FoundOrderNotFoundError{},
		},
	})
}

func orderFoundNotTaken(sentence error) error {
	named := namedOf(sentence)
	facts := factsOf[inventory_mutations.OrderFoundFacts](sentence)

	out := &inventoryv1.OrderFoundNotTakenError{
		ProductId:       named.ProductID,
		OrderId:         named.OrderID,
		TakenFromTeamId: facts.TakenFromTeamID,
		TeamId:          facts.TeamID,
	}

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OrderFoundNotTaken{OrderFoundNotTaken: out},
	})
}

func orderFoundMoreThanTaken(sentence error) error {
	named := namedOf(sentence)
	facts := factsOf[inventory_mutations.OrderFoundFacts](sentence)

	out := &inventoryv1.OrderFoundMoreThanTakenError{
		OrderId:      named.OrderID,
		ProductId:    named.ProductID,
		Took:         facts.Took,
		AlreadyFound: facts.AlreadyFound,
		AtMost:       facts.AtMost,
	}

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OrderFoundMoreThanTaken{OrderFoundMoreThanTaken: out},
	})
}

func orderTakeGone(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OrderTakeGone{
			OrderTakeGone: &inventoryv1.OrderTakeGoneError{OrderId: named.OrderID},
		},
	})
}

func orderFoundReturned(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OrderFoundReturned{
			OrderFoundReturned: &inventoryv1.OrderFoundReturnedError{OrderId: named.OrderID},
		},
	})
}

// ── stock counts (opname) ──

func opnameNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameNotFound{
			OpnameNotFound: &inventoryv1.OpnameNotFoundError{},
		},
	})
}

func opnameRowNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameRowNotFound{
			OpnameRowNotFound: &inventoryv1.OpnameRowNotFoundError{},
		},
	})
}

func opnameRackNotHere(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameRackNotHere{
			OpnameRackNotHere: &inventoryv1.OpnameRackNotHereError{},
		},
	})
}

func opnameRowExists(sentence error) error {
	return refuse(connect.CodeAlreadyExists, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameRowExists{
			OpnameRowExists: &inventoryv1.OpnameRowExistsError{},
		},
	})
}

func opnamePlanTarget(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnamePlanTarget{
			OpnamePlanTarget: &inventoryv1.OpnamePlanTargetError{},
		},
	})
}

func opnameReasonMissing(sentence error) error {
	out := caseFacts[inventoryv1.OpnameReasonMissingError](sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameReasonMissing{OpnameReasonMissing: out},
	})
}

func opnameNotActive(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameNotActive{
			OpnameNotActive: &inventoryv1.OpnameNotActiveError{},
		},
	})
}

func opnameNothingToCount(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameNothingToCount{
			OpnameNothingToCount: &inventoryv1.OpnameNothingToCountError{},
		},
	})
}

func opnameRowCounted(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameRowCounted{
			OpnameRowCounted: &inventoryv1.OpnameRowCountedError{},
		},
	})
}

func opnameRecountUsed(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameRecountUsed{
			OpnameRecountUsed: &inventoryv1.OpnameRecountUsedError{},
		},
	})
}

func opnameNotRevealed(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameNotRevealed{
			OpnameNotRevealed: &inventoryv1.OpnameNotRevealedError{},
		},
	})
}

func opnameNotCounted(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameNotCounted{
			OpnameNotCounted: &inventoryv1.OpnameNotCountedError{},
		},
	})
}

func opnameNeverHere(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameNeverHere{
			OpnameNeverHere: &inventoryv1.OpnameNeverHereError{},
		},
	})
}

func opnameRowsLeft(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameRowsLeft{
			OpnameRowsLeft: &inventoryv1.OpnameRowsLeftError{},
		},
	})
}

func opnameOwnCount(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_OpnameOwnCount{
			OpnameOwnCount: &inventoryv1.OpnameOwnCountError{},
		},
	})
}

// ── restocks ──

func restockNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockNotFound{
			RestockNotFound: &inventoryv1.RestockNotFoundError{},
		},
	})
}

func supplierNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_SupplierNotFound{
			SupplierNotFound: &inventoryv1.SupplierNotFoundError{},
		},
	})
}

func storeNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_StoreNotFound{
			StoreNotFound: &inventoryv1.StoreNotFoundError{},
		},
	})
}

func restockSupplierArchived(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockSupplierArchived{
			RestockSupplierArchived: &inventoryv1.RestockSupplierArchivedError{},
		},
	})
}

func restockStoreArchived(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockStoreArchived{
			RestockStoreArchived: &inventoryv1.RestockStoreArchivedError{},
		},
	})
}

func restockNotOngoing(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockNotOngoing{
			RestockNotOngoing: &inventoryv1.RestockNotOngoingError{},
		},
	})
}

func restockNotAcceptable(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockNotAcceptable{
			RestockNotAcceptable: &inventoryv1.RestockNotAcceptableError{},
		},
	})
}

func restockNotAccepted(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockNotAccepted{
			RestockNotAccepted: &inventoryv1.RestockNotAcceptedError{},
		},
	})
}

func restockNoItems(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockNoItems{
			RestockNoItems: &inventoryv1.RestockNoItemsError{},
		},
	})
}

func restockNotEditable(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockNotEditable{
			RestockNotEditable: &inventoryv1.RestockNotEditableError{},
		},
	})
}

func restockNotArrivable(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockNotArrivable{
			RestockNotArrivable: &inventoryv1.RestockNotArrivableError{},
		},
	})
}

func restockArrivedLinesOnly(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockArrivedLinesOnly{
			RestockArrivedLinesOnly: &inventoryv1.RestockArrivedLinesOnlyError{},
		},
	})
}

func restockLineRemoved(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockLineRemoved{
			RestockLineRemoved: &inventoryv1.RestockLineRemovedError{},
		},
	})
}

func restockArrivedSupplierLocked(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockArrivedSupplierLocked{
			RestockArrivedSupplierLocked: &inventoryv1.RestockArrivedSupplierLockedError{},
		},
	})
}

func restockCountIncomplete(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockCountIncomplete{
			RestockCountIncomplete: &inventoryv1.RestockCountIncompleteError{},
		},
	})
}

func restockOverCount(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockOverCount{
			RestockOverCount: &inventoryv1.RestockOverCountError{},
		},
	})
}

func restockBrokenOverReceived(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockBrokenOverReceived{
			RestockBrokenOverReceived: &inventoryv1.RestockBrokenOverReceivedError{},
		},
	})
}

func restockLineNoPlace(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockLineNoPlace{
			RestockLineNoPlace: &inventoryv1.RestockLineNoPlaceError{},
		},
	})
}

func restockPlacementMismatch(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockPlacementMismatch{
			RestockPlacementMismatch: &inventoryv1.RestockPlacementMismatchError{},
		},
	})
}

func restockPlacementDuplicate(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockPlacementDuplicate{
			RestockPlacementDuplicate: &inventoryv1.RestockPlacementDuplicateError{},
		},
	})
}

func restockProductTwice(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockProductTwice{
			RestockProductTwice: &inventoryv1.RestockProductTwiceError{},
		},
	})
}

func restockProductNotOwned(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockProductNotOwned{
			RestockProductNotOwned: &inventoryv1.RestockProductNotOwnedError{ProductId: named.ProductID},
		},
	})
}

func restockAccountRequired(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockAccountRequired{
			RestockAccountRequired: &inventoryv1.RestockAccountRequiredError{},
		},
	})
}

func restockStoreWithoutSupplier(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockStoreWithoutSupplier{
			RestockStoreWithoutSupplier: &inventoryv1.RestockStoreWithoutSupplierError{},
		},
	})
}

func restockStoreNotTheSuppliers(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockStoreNotTheSuppliers{
			RestockStoreNotTheSuppliers: &inventoryv1.RestockStoreNotTheSuppliersError{},
		},
	})
}

func restockExpiryInvalid(sentence error) error {
	out := caseFacts[inventoryv1.RestockExpiryInvalidError](sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockExpiryInvalid{RestockExpiryInvalid: out},
	})
}

func restockNoteEmpty(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockNoteEmpty{
			RestockNoteEmpty: &inventoryv1.RestockNoteEmptyError{},
		},
	})
}

func restockNoLabelPhoto(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockNoLabelPhoto{
			RestockNoLabelPhoto: &inventoryv1.RestockNoLabelPhotoError{},
		},
	})
}

func accountNotActive(sentence error) error {
	named := namedOf(sentence)
	out := caseFacts[inventoryv1.AccountNotActiveError](sentence)
	out.AccountId = named.AccountID
	out.AccountName = named.AccountName

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_AccountNotActive{AccountNotActive: out},
	})
}

// ── restock tags ──

func restockTagNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockTagNotFound{
			RestockTagNotFound: &inventoryv1.RestockTagNotFoundError{},
		},
	})
}

func restockTagNameEmpty(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockTagNameEmpty{
			RestockTagNameEmpty: &inventoryv1.RestockTagNameEmptyError{},
		},
	})
}

func restockTagNotSystem(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockTagNotSystem{
			RestockTagNotSystem: &inventoryv1.RestockTagNotSystemError{},
		},
	})
}

func restockTagNameTaken(sentence error) error {
	return refuse(connect.CodeAlreadyExists, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockTagNameTaken{
			RestockTagNameTaken: &inventoryv1.RestockTagNameTakenError{},
		},
	})
}

func restockTagAppOwned(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockTagAppOwned{
			RestockTagAppOwned: &inventoryv1.RestockTagAppOwnedError{},
		},
	})
}

// ── received-count corrections (a restock's or a transfer's) ──

func countReasonMissing(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountReasonMissing{
			CountReasonMissing: &inventoryv1.CountReasonMissingError{},
		},
	})
}

func countLineTwice(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountLineTwice{
			CountLineTwice: &inventoryv1.CountLineTwiceError{},
		},
	})
}

func countLineUnknown(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountLineUnknown{
			CountLineUnknown: &inventoryv1.CountLineUnknownError{},
		},
	})
}

func countNoChange(sentence error) error {
	named := namedOf(sentence)
	out := caseFacts[inventoryv1.CountNoChangeError](sentence)
	out.ProductId = named.ProductID
	out.ProductName = named.ProductName

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountNoChange{CountNoChange: out},
	})
}

func countBelowBroken(sentence error) error {
	named := namedOf(sentence)
	out := caseFacts[inventoryv1.CountBelowBrokenError](sentence)
	out.ProductId = named.ProductID
	out.ProductName = named.ProductName

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountBelowBroken{CountBelowBroken: out},
	})
}

func countOverLine(sentence error) error {
	named := namedOf(sentence)
	out := caseFacts[inventoryv1.CountOverLineError](sentence)
	out.ProductId = named.ProductID
	out.ProductName = named.ProductName

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountOverLine{CountOverLine: out},
	})
}

func countNotAccepted(sentence error) error {
	out := caseFacts[inventoryv1.CountNotAcceptedError](sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountNotAccepted{CountNotAccepted: out},
	})
}

func countStale(sentence error) error {
	named := namedOf(sentence)
	out := caseFacts[inventoryv1.CountStaleError](sentence)
	out.ProductId = named.ProductID
	out.ProductName = named.ProductName

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountStale{CountStale: out},
	})
}

func countOverBatch(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountOverBatch{
			CountOverBatch: &inventoryv1.CountOverBatchError{},
		},
	})
}

func countOverRack(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CountOverRack{
			CountOverRack: &inventoryv1.CountOverRackError{},
		},
	})
}

// ── warehouse transfers ──

func transferNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferNotFound{
			TransferNotFound: &inventoryv1.TransferNotFoundError{},
		},
	})
}

func transferWrongStatus(sentence error) error {
	out := caseFacts[inventoryv1.TransferWrongStatusError](sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferWrongStatus{TransferWrongStatus: out},
	})
}

func transferToItself(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferToItself{
			TransferToItself: &inventoryv1.TransferToItselfError{},
		},
	})
}

func transferProductTwice(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferProductTwice{
			TransferProductTwice: &inventoryv1.TransferProductTwiceError{},
		},
	})
}

func transferProductNotOwned(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferProductNotOwned{
			TransferProductNotOwned: &inventoryv1.TransferProductNotOwnedError{ProductId: named.ProductID},
		},
	})
}

func transferAccountRequired(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferAccountRequired{
			TransferAccountRequired: &inventoryv1.TransferAccountRequiredError{},
		},
	})
}

func transferCountEveryLine(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferCountEveryLine{
			TransferCountEveryLine: &inventoryv1.TransferCountEveryLineError{},
		},
	})
}

func transferCountInvalid(sentence error) error {
	named := namedOf(sentence)
	out := caseFacts[inventoryv1.TransferCountInvalidError](sentence)
	out.ProductId = named.ProductID
	out.ProductName = named.ProductName

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferCountInvalid{TransferCountInvalid: out},
	})
}

func transferNoLabelPhoto(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_TransferNoLabelPhoto{
			TransferNoLabelPhoto: &inventoryv1.TransferNoLabelPhotoError{},
		},
	})
}

// ── custom shipments (a sample, a reship, a supplier's reshipping) ──

func customShipmentNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentNotFound{
			CustomShipmentNotFound: &inventoryv1.CustomShipmentNotFoundError{},
		},
	})
}

func customShipmentRestockNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentRestockNotFound{
			CustomShipmentRestockNotFound: &inventoryv1.CustomShipmentRestockNotFoundError{},
		},
	})
}

func customShipmentKeyUsed(sentence error) error {
	return refuse(connect.CodeAlreadyExists, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentKeyUsed{
			CustomShipmentKeyUsed: &inventoryv1.CustomShipmentKeyUsedError{},
		},
	})
}

func customShipmentNotReceived(sentence error) error {
	out := caseFacts[inventoryv1.CustomShipmentNotReceivedError](sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentNotReceived{CustomShipmentNotReceived: out},
	})
}

func customShipmentAccountNeeded(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentAccountNeeded{
			CustomShipmentAccountNeeded: &inventoryv1.CustomShipmentAccountNeededError{},
		},
	})
}

func customShipmentWarehousePays(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentWarehousePays{
			CustomShipmentWarehousePays: &inventoryv1.CustomShipmentWarehousePaysError{},
		},
	})
}

func customShipmentSampleShape(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentSampleShape{
			CustomShipmentSampleShape: &inventoryv1.CustomShipmentSampleShapeError{},
		},
	})
}

func customShipmentReshipShape(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentReshipShape{
			CustomShipmentReshipShape: &inventoryv1.CustomShipmentReshipShapeError{},
		},
	})
}

func customShipmentLineTwice(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentLineTwice{
			CustomShipmentLineTwice: &inventoryv1.CustomShipmentLineTwiceError{},
		},
	})
}

func customShipmentNotOwned(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentNotOwned{
			CustomShipmentNotOwned: &inventoryv1.CustomShipmentNotOwnedError{ProductId: named.ProductID},
		},
	})
}

func customShipmentWrongWarehouse(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentWrongWarehouse{
			CustomShipmentWrongWarehouse: &inventoryv1.CustomShipmentWrongWarehouseError{},
		},
	})
}

func customShipmentLineUnknown(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentLineUnknown{
			CustomShipmentLineUnknown: &inventoryv1.CustomShipmentLineUnknownError{LineId: named.LineID},
		},
	})
}

func customShipmentTwoSuppliers(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentTwoSuppliers{
			CustomShipmentTwoSuppliers: &inventoryv1.CustomShipmentTwoSuppliersError{},
		},
	})
}

func customShipmentWrongStatus(sentence error) error {
	out := caseFacts[inventoryv1.CustomShipmentWrongStatusError](sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentWrongStatus{CustomShipmentWrongStatus: out},
	})
}

func customShipmentTeamPaysNot(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentTeamPaysNot{
			CustomShipmentTeamPaysNot: &inventoryv1.CustomShipmentTeamPaysNotError{},
		},
	})
}

func notARequestedParcelSample(sentence error) error {
	facts := factsOf[inventory_mutations.ParcelSampleFacts](sentence)

	out := &inventoryv1.NotARequestedParcelSampleError{
		CustomShipmentId: facts.ShipmentID,
		Kind:             customShipmentKindToProto(facts.Kind),
		Status:           customShipmentStatusToProto(facts.Status),
		TransactionId:    facts.TransactionID,
		TeamId:           facts.TeamID,
		WarehouseId:      facts.WarehouseID,
	}

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_NotARequestedParcelSample{NotARequestedParcelSample: out},
	})
}

func customShipmentCostNeeded(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentCostNeeded{
			CustomShipmentCostNeeded: &inventoryv1.CustomShipmentCostNeededError{},
		},
	})
}

func customShipmentCostRefused(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentCostRefused{
			CustomShipmentCostRefused: &inventoryv1.CustomShipmentCostRefusedError{},
		},
	})
}

func missingLineUnknown(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MissingLineUnknown{
			MissingLineUnknown: &inventoryv1.MissingLineUnknownError{LineId: named.LineID},
		},
	})
}

func missingLineTwice(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MissingLineTwice{
			MissingLineTwice: &inventoryv1.MissingLineTwiceError{
				LineId: named.LineID,
				RackId: named.RackID,
			},
		},
	})
}

func missingRack(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MissingRack{
			MissingRack: &inventoryv1.MissingRackError{LineId: named.LineID, RackId: named.RackID},
		},
	})
}

func missingReshipRack(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MissingReshipRack{
			MissingReshipRack: &inventoryv1.MissingReshipRackError{LineId: named.LineID},
		},
	})
}

func missingTooMany(sentence error) error {
	named := namedOf(sentence)
	out := caseFacts[inventoryv1.MissingTooManyError](sentence)
	out.LineId = named.LineID
	out.ProductId = named.ProductID
	out.RackId = named.RackID

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MissingTooMany{MissingTooMany: out},
	})
}

func inboundOnly(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_InboundOnly{
			InboundOnly: &inventoryv1.InboundOnlyError{},
		},
	})
}

func inboundLineUnknown(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_InboundLineUnknown{
			InboundLineUnknown: &inventoryv1.InboundLineUnknownError{},
		},
	})
}

func inboundLineTwice(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_InboundLineTwice{
			InboundLineTwice: &inventoryv1.InboundLineTwiceError{},
		},
	})
}

func inboundCountMissing(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_InboundCountMissing{
			InboundCountMissing: &inventoryv1.InboundCountMissingError{},
		},
	})
}

func inboundOverCount(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_InboundOverCount{
			InboundOverCount: &inventoryv1.InboundOverCountError{},
		},
	})
}

func inboundBrokenOverReceived(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_InboundBrokenOverReceived{
			InboundBrokenOverReceived: &inventoryv1.InboundBrokenOverReceivedError{},
		},
	})
}

func inboundNoRack(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_InboundNoRack{
			InboundNoRack: &inventoryv1.InboundNoRackError{},
		},
	})
}

// ── custom shipment tags ──

func customShipmentTagNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentTagNotFound{
			CustomShipmentTagNotFound: &inventoryv1.CustomShipmentTagNotFoundError{},
		},
	})
}

func customShipmentTagNameEmpty(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentTagNameEmpty{
			CustomShipmentTagNameEmpty: &inventoryv1.CustomShipmentTagNameEmptyError{},
		},
	})
}

func customShipmentTagNotSystem(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentTagNotSystem{
			CustomShipmentTagNotSystem: &inventoryv1.CustomShipmentTagNotSystemError{},
		},
	})
}

func customShipmentTagNameTaken(sentence error) error {
	return refuse(connect.CodeAlreadyExists, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentTagNameTaken{
			CustomShipmentTagNameTaken: &inventoryv1.CustomShipmentTagNameTakenError{},
		},
	})
}

func customShipmentTagAppOwned(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CustomShipmentTagAppOwned{
			CustomShipmentTagAppOwned: &inventoryv1.CustomShipmentTagAppOwnedError{},
		},
	})
}

// ── restock resolutions (a problem restock settled) ──

func resolutionKeyUsed(sentence error) error {
	return refuse(connect.CodeAlreadyExists, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ResolutionKeyUsed{
			ResolutionKeyUsed: &inventoryv1.ResolutionKeyUsedError{},
		},
	})
}

func resolutionParcelNotFound(sentence error) error {
	return refuse(connect.CodeNotFound, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ResolutionParcelNotFound{
			ResolutionParcelNotFound: &inventoryv1.ResolutionParcelNotFoundError{},
		},
	})
}

func resolutionNotAProblem(sentence error) error {
	out := caseFacts[inventoryv1.ResolutionNotAProblemError](sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ResolutionNotAProblem{ResolutionNotAProblem: out},
	})
}

func resolutionReturnOnLost(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ResolutionReturnOnLost{
			ResolutionReturnOnLost: &inventoryv1.ResolutionReturnOnLostError{},
		},
	})
}

// createBatchOwnerOnly is a created batch's create, edit or cancel by anyone but the selling team's Owner, Root or the
// Administrator (mayCreateBatch).
func createBatchOwnerOnly(sentence error) error {
	return refuse(connect.CodePermissionDenied, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CreateBatchOwnerOnly{
			CreateBatchOwnerOnly: &inventoryv1.CreateBatchOwnerOnlyError{},
		},
	})
}

// restockIsCreatedBatch is a parcel's act — Tandai Tiba, give up as lost, a resolution — on a created batch.
func restockIsCreatedBatch(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockIsCreatedBatch{
			RestockIsCreatedBatch: &inventoryv1.RestockIsCreatedBatchError{},
		},
	})
}

// createdBatchNotOpen is an edit or cancel of a created batch the warehouse already received, or that was cancelled.
func createdBatchNotOpen(sentence error) error {
	out := caseFacts[inventoryv1.CreatedBatchNotOpenError](sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CreatedBatchNotOpen{CreatedBatchNotOpen: out},
	})
}

// createdBatchNoCourier is a courier's charge sent with a created batch's Terima — it has no courier.
func createdBatchNoCourier(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CreatedBatchNoCourier{
			CreatedBatchNoCourier: &inventoryv1.CreatedBatchNoCourierError{},
		},
	})
}

// createdBatchCorrectionClaims is KOREKSI JUMLAH TERIMA of a created batch's line that meets a lost unit — claimed at
// its Terima, or an open loss beside a raise — naming the line's product: Sesuaikan Stok is the way.
func createdBatchCorrectionClaims(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_CreatedBatchCorrectionClaims{
			CreatedBatchCorrectionClaims: &inventoryv1.CreatedBatchCorrectionClaimsError{
				ProductId:   named.ProductID,
				ProductName: named.ProductName,
			},
		},
	})
}

func resolutionParcelTaken(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ResolutionParcelTaken{
			ResolutionParcelTaken: &inventoryv1.ResolutionParcelTakenError{},
		},
	})
}

func resolutionParcelDead(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ResolutionParcelDead{
			ResolutionParcelDead: &inventoryv1.ResolutionParcelDeadError{},
		},
	})
}

func restockAlreadySettled(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_RestockAlreadySettled{
			RestockAlreadySettled: &inventoryv1.RestockAlreadySettledError{},
		},
	})
}

func resolutionShapeInvalid(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ResolutionShapeInvalid{
			ResolutionShapeInvalid: &inventoryv1.ResolutionShapeInvalidError{},
		},
	})
}

func reshippingNotOwned(sentence error) error {
	named := namedOf(sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ReshippingNotOwned{
			ReshippingNotOwned: &inventoryv1.ReshippingNotOwnedError{ProductId: named.ProductID},
		},
	})
}

func reshippingLineTwice(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ReshippingLineTwice{
			ReshippingLineTwice: &inventoryv1.ReshippingLineTwiceError{},
		},
	})
}

func reshippingSupplierInvalid(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_ReshippingSupplierInvalid{
			ReshippingSupplierInvalid: &inventoryv1.ReshippingSupplierInvalidError{},
		},
	})
}

// ── reads ──

func stockSearchTooShort(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_StockSearchTooShort{
			StockSearchTooShort: &inventoryv1.StockSearchTooShortError{},
		},
	})
}

func supplierGoodsGroupUnknown(sentence error) error {
	out := caseFacts[inventoryv1.SupplierGoodsGroupUnknownError](sentence)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_SupplierGoodsGroupUnknown{SupplierGoodsGroupUnknown: out},
	})
}

// metricFieldUnknown is a stock metric's search selecting a field the metric (`metric`, its message) does not have.
func metricFieldUnknown(metric protoreflect.FullName, field protoreflect.Name) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("%s has no field %s", metric, field), &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MetricFieldUnknown{
			MetricFieldUnknown: &inventoryv1.MetricFieldUnknownError{Field: string(field)},
		},
	})
}

// metricValueHidden is a warehouse sorting the stock metric `metricID` by the goods' value, which it does not read
// (a-warehouse-sees-no-seller-money).
func metricValueHidden(metricID string, field protoreflect.Name) error {
	sentence := fmt.Errorf("a warehouse reads %s without the goods' value — %s cannot be sorted by", metricID, field)

	return refuse(connect.CodeInvalidArgument, sentence, &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MetricValueHidden{
			MetricValueHidden: &inventoryv1.MetricValueHiddenError{MetricId: metricID, Field: string(field)},
		},
	})
}

// inTransitDayNotADay is WarehouseTransferInTransitAsOf's (and CreatedBatchValueAsOf's) day that matches the pattern
// but is not on the calendar ("2026-02-31") — the metric reads' own refusal for a window's last day that is not a day
// (its `metric_refused` case, which the screen already says), since the day is the edge a window's last day would be.
func inTransitDayNotADay(raw string) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("day is not a day: %q", raw), &inventoryv1.InventoryServiceError{
		Err: &inventoryv1.InventoryServiceError_MetricRefused{
			MetricRefused: &analytic_basev1.MetricRefusal{
				Reason:  analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_DATE_MAX_NOT_A_DAY,
				DateMax: raw,
			},
		},
	})
}
