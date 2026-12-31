package inventory_v1

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// THE HELPERS' TABLE (#527) — every helper of refusals.go, called the way its sites call it: its Connect code, its case
// with every field it carries (proto.Equal — a field read from the wrong place fails), and its message byte for byte the
// English sentence the refusal sent before (s527/api.md; each-service-declares-its-refusals-as-one-error-oneof). A pure
// unit test — no database. Its rows are generated from the cases (s527b/gen_test.py) and must cover every case of
// InventoryServiceError: a case added without a row fails TestRefusalHelpersCoverEveryCase.

// refusalIn is the InventoryServiceError a refusal carries as its detail (refusals_test.go's refusalOf, for this package).
func refusalIn(t *testing.T, err error) *inventoryv1.InventoryServiceError {
	t.Helper()

	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		t.Fatalf("%v is not a Connect error", err)
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*inventoryv1.InventoryServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no InventoryServiceError detail", err)

	return nil
}

// namedRefusal is a sentence as an origin sends it: every id a NamedError can carry, each a different number, so a
// helper reading the wrong one fails its row — and the facts its words hold.
func namedRefusal(sentence error, facts any) error {
	return &inventory_mutations.NamedError{
		Err:         sentence,
		ProductID:   11,
		ProductName: "Kopi",
		OrderID:     12,
		LineID:      13,
		RackID:      14,
		AccountID:   15,
		AccountName: "BCA",
		Facts:       facts,
	}
}

type refusalRow struct {
	name string
	err  error
	code connect.Code
	msg  string
	want *inventoryv1.InventoryServiceError
}

func refusalRows() []refusalRow {
	started := time.Date(2026, 12, 22, 3, 15, 0, 0, time.UTC)
	_, noMetric := inventoryv1metric.InventoryAnalyticServiceMetrics{}.MetricData(context.Background(),
		connect.NewRequest(&inventoryv1.MetricDataRequest{}))
	lock := func(name string) inventory_ledgers.CountLock {
		l := inventory_ledgers.CountLock{
			SessionID: 31, StartedByID: 5, StartedAt: started, PlacementCode: "A-01", ProductName: "Kopi", StartedByName: name,
		}
		l.ProductID = 7

		return l
	}
	activeCount := func() *models.OpnameSession {
		s := &models.OpnameSession{}
		s.ID = 31
		s.CreatedByID = 5
		s.CreatedAt = started

		return s
	}
	keyUsed := inventoryv1.OrderTransactionRefusalReason_ORDER_TRANSACTION_REFUSAL_REASON_KEY_USED
	beingCounted := inventoryv1.OrderTransactionRefusalReason_ORDER_TRANSACTION_REFUSAL_REASON_BEING_COUNTED
	short := &inventory_mutations.ShortLinesError{Lines: []inventory_ledgers.NotEnoughStockError{
		{ProductID: 7, Wanted: 5, Available: 3}, {ProductID: 8, Wanted: 2, Available: 0},
	}}
	shortWant := []*inventoryv1.ShortLine{{ProductId: 7, Wanted: 5, Available: 3}, {ProductId: 8, Wanted: 2, Available: 0}}
	held := []*inventoryv1.RestockReferenceHeld{{
		Reference:    inventoryv1.RestockReference_RESTOCK_REFERENCE_RECEIPT,
		HolderId:     502,
		HolderStatus: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ARRIVED,
	}}
	_, unknownGroup := supplierGoodsKey(inventoryv1.SupplierGoodsGroup(99))

	return []refusalRow{
		{
			name: "order_line_twice",
			err:  orderLineTwice(namedRefusal(errOrderLineTwice, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "an order transaction lists each product once",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderLineTwice{OrderLineTwice: &inventoryv1.OrderLineTwiceError{}}},
		},
		{
			name: "order_transaction_not_found",
			err:  orderTransactionNotFound(namedRefusal(errOrderTransactionMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "order transaction not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderTransactionNotFound{OrderTransactionNotFound: &inventoryv1.OrderTransactionNotFoundError{}}},
		},
		{
			name: "return_take_not_found",
			err:  returnTakeNotFound(namedRefusal(errReturnTakeMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "no order take with that id for this selling team",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReturnTakeNotFound{ReturnTakeNotFound: &inventoryv1.ReturnTakeNotFoundError{}}},
		},
		{
			name: "return_count_mismatch",
			err:  returnCountMismatch(namedRefusal(inventory_mutations.ErrReturnCount, inventory_mutations.ReturnCountFacts{Reason: inventory_mutations.ReturnUnitsDoNotAddUp, Sound: 1, Broken: 2, Missing: 3, Drew: 7, Placed: 4, Counted: 5, Taken: 6})),
			code: connect.CodeInvalidArgument,
			msg:  "the return's count does not match what the order took",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReturnCountMismatch{ReturnCountMismatch: &inventoryv1.ReturnCountMismatchError{ProductId: 11, Reason: inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_UNITS_DO_NOT_ADD_UP, Sound: 1, Broken: 2, Missing: 3, Drew: 7, Placed: 4, Counted: 5, Taken: 6}}},
		},
		{
			name: "return_already_shelved",
			err:  returnAlreadyShelved(namedRefusal(errReturnShelved, nil)),
			code: connect.CodeAlreadyExists,
			msg:  "this order's return is already on the shelf",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReturnAlreadyShelved{ReturnAlreadyShelved: &inventoryv1.ReturnAlreadyShelvedError{}}},
		},
		{
			name: "rack_not_found",
			err:  rackNotFound(namedRefusal(errRackMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "rack not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RackNotFound{RackNotFound: &inventoryv1.RackNotFoundError{}}},
		},
		{
			name: "rack_code_taken",
			err:  rackCodeTaken(namedRefusal(errRackCodeTaken, nil)),
			code: connect.CodeAlreadyExists,
			msg:  "a rack with this code already exists in this warehouse",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RackCodeTaken{RackCodeTaken: &inventoryv1.RackCodeTakenError{}}},
		},
		{
			name: "rack_holds_stock",
			err:  rackHoldsStock(namedRefusal(errRackHoldsStock, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "this rack still holds stock — move it off the rack first",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RackHoldsStock{RackHoldsStock: &inventoryv1.RackHoldsStockError{}}},
		},
		{
			name: "move_to_itself",
			err:  moveToItself(namedRefusal(errMoveToItself, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a move never ends on the rack it leaves",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MoveToItself{MoveToItself: &inventoryv1.MoveToItselfError{}}},
		},
		{
			name: "move_line_twice",
			err:  moveLineTwice(namedRefusal(errMoveLineTwice, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a move sends a product to a rack once",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MoveLineTwice{MoveLineTwice: &inventoryv1.MoveLineTwiceError{}}},
		},
		{
			name: "not_on_the_rack",
			err:  notOnTheRack(namedRefusal(inventory_mutations.ErrNotOnTheRack, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the product is not on the rack",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NotOnTheRack{NotOnTheRack: &inventoryv1.NotOnTheRackError{ProductId: 11}}},
		},
		{
			name: "adjust_no_rack",
			err:  adjustNoRack(namedRefusal(errAdjustNoPlace, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a stock-take must say which rack it counted",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_AdjustNoRack{AdjustNoRack: &inventoryv1.AdjustNoRackError{}}},
		},
		{
			name: "adjust_unplaced",
			err:  adjustUnplaced(namedRefusal(errAdjustUnplaced, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "every unit is on a rack — name the rack that was counted",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_AdjustUnplaced{AdjustUnplaced: &inventoryv1.AdjustUnplacedError{}}},
		},
		{
			name: "adjust_found",
			err:  adjustFound(namedRefusal(errAdjustFound, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a found is reported with FoundRequestService.FoundRequestCreate — it waits for the warehouse Owner or Admin and posts nothing until approved",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_AdjustFound{AdjustFound: &inventoryv1.AdjustFoundError{}}},
		},
		{
			name: "adjust_batch_args",
			err:  adjustBatchArgs(namedRefusal(errAdjustBatchArgs, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a damaged/lost adjust needs a batch and a positive quantity",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_AdjustBatchArgs{AdjustBatchArgs: &inventoryv1.AdjustBatchArgsError{}}},
		},
		{
			name: "batch_not_here",
			err:  batchNotHere(namedRefusal(inventory_mutations.ErrBatchNotHere, nil)),
			code: connect.CodeNotFound,
			msg:  "batch not found for this product in this warehouse",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_BatchNotHere{BatchNotHere: &inventoryv1.BatchNotHereError{}}},
		},
		{
			name: "never_stocked_here",
			err:  neverStockedHere(namedRefusal(inventory_mutations.ErrNeverStockedHere, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "this product has never been in this warehouse — it comes in by its team's restock",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NeverStockedHere{NeverStockedHere: &inventoryv1.NeverStockedHereError{ProductId: 11}}},
		},
		{
			name: "count_takes_more_than_held",
			err:  countTakesMoreThanHeld(namedRefusal(inventory_mutations.ErrCountTakesMoreThanHeld, inventory_mutations.CountTakesMoreFacts{Wanted: 5, Available: 3})),
			code: connect.CodeFailedPrecondition,
			msg:  "the count takes more units than the product's batches hold",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountTakesMoreThanHeld{CountTakesMoreThanHeld: &inventoryv1.CountTakesMoreThanHeldError{ProductId: 11, Wanted: 5, Available: 3}}},
		},
		{
			name: "batch_not_found",
			err:  batchNotFound(namedRefusal(errBatchMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "batch not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_BatchNotFound{BatchNotFound: &inventoryv1.BatchNotFoundError{}}},
		},
		{
			name: "delivery_not_found",
			err:  deliveryNotFound(namedRefusal(errDeliveryMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "delivery not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_DeliveryNotFound{DeliveryNotFound: &inventoryv1.DeliveryNotFoundError{}}},
		},
		{
			name: "revalue_reason_missing",
			err:  revalueReasonMissing(namedRefusal(errRevalueReasonMissing, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a price correction needs a reason",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RevalueReasonMissing{RevalueReasonMissing: &inventoryv1.RevalueReasonMissingError{}}},
		},
		{
			name: "reason_too_long",
			err:  reasonTooLong(namedRefusal(errRevalueReasonTooLong, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "the reason is at most 200 characters",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReasonTooLong{ReasonTooLong: &inventoryv1.ReasonTooLongError{}}},
		},
		{
			name: "revalue_price_not_positive",
			err:  revaluePriceNotPositive(namedRefusal(errRevaluePriceNotPositive, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "the new unit price must be above Rp 0",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RevaluePriceNotPositive{RevaluePriceNotPositive: &inventoryv1.RevaluePriceNotPositiveError{}}},
		},
		{
			name: "revalue_no_units",
			err:  revalueNoUnits(namedRefusal(inventory_mutations.ErrRevalueNoUnits, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the batch has no units left — a price correction changes only the units left",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RevalueNoUnits{RevalueNoUnits: &inventoryv1.RevalueNoUnitsError{}}},
		},
		{
			name: "revalue_price_moved",
			err: revaluePriceMoved(&inventory_mutations.RevalueRefusal{
				Kind:      inventory_mutations.ErrRevaluePriceMoved,
				Text:      "batch #7's price changed to Rp 13.000 since the form opened — check it and correct again",
				BatchID:   7,
				PriceUnit: 13000,
			}),
			code: connect.CodeFailedPrecondition,
			msg:  "batch #7's price changed to Rp 13.000 since the form opened — check it and correct again",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RevaluePriceMoved{
				RevaluePriceMoved: &inventoryv1.RevaluePriceMovedError{BatchId: 7, PriceUnit: 13000},
			}},
		},
		{
			name: "revalue_same_price",
			err:  revalueSamePrice(namedRefusal(inventory_mutations.ErrRevalueSamePrice, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the batch is already at that price",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RevalueSamePrice{RevalueSamePrice: &inventoryv1.RevalueSamePriceError{}}},
		},
		{
			name: "found_not_found",
			err:  foundNotFound(namedRefusal(errFoundMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "found request not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundNotFound{FoundNotFound: &inventoryv1.FoundNotFoundError{}}},
		},
		{
			name: "found_args",
			err:  foundArgs(namedRefusal(errFoundArgs, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a found names a product, a rack and a positive quantity",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundArgs{FoundArgs: &inventoryv1.FoundArgsError{}}},
		},
		{
			name: "found_not_waiting",
			err:  foundNotWaiting(namedRefusal(errFoundNotWaiting, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the found request is no longer waiting — it was approved, rejected or settled by a count",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundNotWaiting{FoundNotWaiting: &inventoryv1.FoundNotWaitingError{}}},
		},
		{
			name: "found_own_report",
			err:  foundOwnReport(namedRefusal(errFoundOwnReport, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "you reported this found — another Owner or Admin approves it",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundOwnReport{FoundOwnReport: &inventoryv1.FoundOwnReportError{}}},
		},
		{
			name: "found_reason_missing",
			err:  foundReasonMissing(namedRefusal(errFoundReasonMissing, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a rejection says why — the reporter reads it",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundReasonMissing{FoundReasonMissing: &inventoryv1.FoundReasonMissingError{}}},
		},
		{
			name: "found_product_not_found",
			err:  foundProductNotFound(namedRefusal(errFoundProductMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "product not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundProductNotFound{FoundProductNotFound: &inventoryv1.FoundProductNotFoundError{}}},
		},
		{
			name: "found_rack_gone",
			err:  foundRackGone(namedRefusal(errFoundRackGone, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the rack was deleted — reject the request",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundRackGone{FoundRackGone: &inventoryv1.FoundRackGoneError{}}},
		},
		{
			name: "found_no_price",
			err:  foundNoPrice(namedRefusal(errFoundNoPrice, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "nothing to claim and the team never had a batch of this product here — it cannot post",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundNoPrice{FoundNoPrice: &inventoryv1.FoundNoPriceError{}}},
		},
		{
			name: "found_order_no_take",
			err:  foundOrderNoTake(namedRefusal(errFoundOrderNoTake, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the order took no stock — there is no cost to bring its units back at",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundOrderNoTake{FoundOrderNoTake: &inventoryv1.FoundOrderNoTakeError{OrderId: 12}}},
		},
		{
			name: "found_order_not_found",
			err:  foundOrderNotFound(namedRefusal(errors.New("no order #9 shipped from this warehouse"), nil)),
			code: connect.CodeNotFound,
			msg:  "no order #9 shipped from this warehouse",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundOrderNotFound{FoundOrderNotFound: &inventoryv1.FoundOrderNotFoundError{}}},
		},
		{
			name: "order_found_not_taken",
			err:  orderFoundNotTaken(namedRefusal(inventory_mutations.ErrOrderFoundNotTaken, inventory_mutations.OrderFoundFacts{TakenFromTeamID: 3, TeamID: 4})),
			code: connect.CodeFailedPrecondition,
			msg:  "the lost order's take never drew this product for its team",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderFoundNotTaken{OrderFoundNotTaken: &inventoryv1.OrderFoundNotTakenError{ProductId: 11, OrderId: 12, TakenFromTeamId: 3, TeamId: 4}}},
		},
		{
			name: "order_found_more_than_taken",
			err:  orderFoundMoreThanTaken(namedRefusal(inventory_mutations.ErrOrderFoundMoreThanTaken, inventory_mutations.OrderFoundFacts{Took: 5, AlreadyFound: 2, AtMost: 3})),
			code: connect.CodeFailedPrecondition,
			msg:  "more units than the lost order took",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderFoundMoreThanTaken{OrderFoundMoreThanTaken: &inventoryv1.OrderFoundMoreThanTakenError{OrderId: 12, ProductId: 11, Took: 5, AlreadyFound: 2, AtMost: 3}}},
		},
		{
			name: "order_take_gone",
			err:  orderTakeGone(namedRefusal(inventory_mutations.ErrOrderTakeGone, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the lost order's take is not a standing take of this warehouse",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderTakeGone{OrderTakeGone: &inventoryv1.OrderTakeGoneError{OrderId: 12}}},
		},
		{
			name: "order_found_returned",
			err:  orderFoundReturned(namedRefusal(inventory_mutations.ErrOrderFoundReturned, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the order's parcel already came back as its return",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderFoundReturned{OrderFoundReturned: &inventoryv1.OrderFoundReturnedError{OrderId: 12}}},
		},
		{
			name: "opname_not_found",
			err:  opnameNotFound(namedRefusal(errOpnameSessionMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "opname session not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameNotFound{OpnameNotFound: &inventoryv1.OpnameNotFoundError{}}},
		},
		{
			name: "opname_row_not_found",
			err:  opnameRowNotFound(namedRefusal(errOpnameRowMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "opname row not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameRowNotFound{OpnameRowNotFound: &inventoryv1.OpnameRowNotFoundError{}}},
		},
		{
			name: "opname_rack_not_here",
			err:  opnameRackNotHere(namedRefusal(errOpnameRackNotHere, nil)),
			code: connect.CodeNotFound,
			msg:  "the rack is not in this count",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameRackNotHere{OpnameRackNotHere: &inventoryv1.OpnameRackNotHereError{}}},
		},
		{
			name: "opname_row_exists",
			err:  opnameRowExists(namedRefusal(errOpnameRowExists, nil)),
			code: connect.CodeAlreadyExists,
			msg:  "the product already has a row on this rack",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameRowExists{OpnameRowExists: &inventoryv1.OpnameRowExistsError{}}},
		},
		{
			name: "opname_plan_target",
			err:  opnamePlanTarget(namedRefusal(errOpnamePlanTarget, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a plan names exactly its own target: a team, a product or a rack — and `all` none",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnamePlanTarget{OpnamePlanTarget: &inventoryv1.OpnamePlanTargetError{}}},
		},
		{
			name: "opname_reason_missing",
			err:  opnameReasonMissing(namedRefusal(errOpnameReasonMissing, &inventoryv1.OpnameReasonMissingError{DraftType: inventoryv1.OpnameDraftType_OPNAME_DRAFT_TYPE_LOST})),
			code: connect.CodeInvalidArgument,
			msg:  "every draft needs its reason",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameReasonMissing{OpnameReasonMissing: &inventoryv1.OpnameReasonMissingError{DraftType: inventoryv1.OpnameDraftType_OPNAME_DRAFT_TYPE_LOST}}},
		},
		{
			name: "opname_not_active",
			err:  opnameNotActive(namedRefusal(errOpnameNotActive, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the count is not active",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameNotActive{OpnameNotActive: &inventoryv1.OpnameNotActiveError{}}},
		},
		{
			name: "opname_nothing_to_count",
			err:  opnameNothingToCount(namedRefusal(errOpnameNothingToCount, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the plan selects no shelf row — nothing to count",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameNothingToCount{OpnameNothingToCount: &inventoryv1.OpnameNothingToCountError{}}},
		},
		{
			name: "opname_row_counted",
			err:  opnameRowCounted(namedRefusal(errOpnameRowCounted, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the row is counted — the admin sends it back to count it again",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameRowCounted{OpnameRowCounted: &inventoryv1.OpnameRowCountedError{}}},
		},
		{
			name: "opname_recount_used",
			err:  opnameRecountUsed(namedRefusal(errOpnameRecountUsed, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the one recount is used",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameRecountUsed{OpnameRecountUsed: &inventoryv1.OpnameRecountUsedError{}}},
		},
		{
			name: "opname_not_revealed",
			err:  opnameNotRevealed(namedRefusal(errOpnameNotRevealed, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "count the row first",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameNotRevealed{OpnameNotRevealed: &inventoryv1.OpnameNotRevealedError{}}},
		},
		{
			name: "opname_not_counted",
			err:  opnameNotCounted(namedRefusal(errOpnameNotCounted, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "only a counted row is sent back",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameNotCounted{OpnameNotCounted: &inventoryv1.OpnameNotCountedError{}}},
		},
		{
			name: "opname_never_here",
			err:  opnameNeverHere(namedRefusal(errOpnameNeverHere, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "its team never had this product in this warehouse — take it off the rack; the team restocks it",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameNeverHere{OpnameNeverHere: &inventoryv1.OpnameNeverHereError{}}},
		},
		{
			name: "opname_rows_left",
			err:  opnameRowsLeft(namedRefusal(errOpnameRowsLeft, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "rows of the count are not counted yet",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameRowsLeft{OpnameRowsLeft: &inventoryv1.OpnameRowsLeftError{}}},
		},
		{
			name: "opname_own_count",
			err:  opnameOwnCount(namedRefusal(errOpnameOwnCount, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "you counted rows of this count — another Owner or Admin finalizes it",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameOwnCount{OpnameOwnCount: &inventoryv1.OpnameOwnCountError{}}},
		},
		{
			name: "restock_not_found",
			err:  restockNotFound(namedRefusal(errRestockMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "restock request not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockNotFound{RestockNotFound: &inventoryv1.RestockNotFoundError{}}},
		},
		{
			name: "supplier_not_found",
			err:  supplierNotFound(namedRefusal(errRestockSupplierMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "supplier not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_SupplierNotFound{SupplierNotFound: &inventoryv1.SupplierNotFoundError{}}},
		},
		{
			name: "store_not_found",
			err:  storeNotFound(namedRefusal(errRestockStoreMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "store not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_StoreNotFound{StoreNotFound: &inventoryv1.StoreNotFoundError{}}},
		},
		{
			name: "restock_supplier_archived",
			err:  restockSupplierArchived(namedRefusal(errRestockSupplierArchived, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "supplier is archived — unarchive it to restock from it again",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockSupplierArchived{RestockSupplierArchived: &inventoryv1.RestockSupplierArchivedError{}}},
		},
		{
			name: "restock_store_archived",
			err:  restockStoreArchived(namedRefusal(errRestockStoreArchived, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "store is archived — unarchive it to pick it again",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockStoreArchived{RestockStoreArchived: &inventoryv1.RestockStoreArchivedError{}}},
		},
		{
			name: "restock_not_ongoing",
			err:  restockNotOngoing(namedRefusal(errRestockNotOngoing, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "restock request is not ongoing",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockNotOngoing{RestockNotOngoing: &inventoryv1.RestockNotOngoingError{}}},
		},
		{
			name: "restock_not_acceptable",
			err:  restockNotAcceptable(namedRefusal(errRestockNotAcceptable, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "restock request can only be accepted while ongoing or arrived",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockNotAcceptable{RestockNotAcceptable: &inventoryv1.RestockNotAcceptableError{}}},
		},
		{
			name: "restock_not_accepted",
			err:  restockNotAccepted(namedRefusal(errRestockNotAccepted, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "restock request is not accepted",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockNotAccepted{RestockNotAccepted: &inventoryv1.RestockNotAcceptedError{}}},
		},
		{
			name: "restock_no_items",
			err:  restockNoItems(namedRefusal(errRestockNoItems, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "restock request has no items",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockNoItems{RestockNoItems: &inventoryv1.RestockNoItemsError{}}},
		},
		{
			name: "restock_not_editable",
			err:  restockNotEditable(namedRefusal(errRestockNotEditable, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "a restock is edited only while ongoing or arrived",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockNotEditable{RestockNotEditable: &inventoryv1.RestockNotEditableError{}}},
		},
		{
			name: "restock_not_arrivable",
			err:  restockNotArrivable(namedRefusal(errRestockNotArrivable, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "only a restock on its way, or given up as lost, can be set arrived",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockNotArrivable{RestockNotArrivable: &inventoryv1.RestockNotArrivableError{}}},
		},
		{
			name: "restock_arrived_lines_only",
			err:  restockArrivedLinesOnly(namedRefusal(errRestockArrivedLinesOnly, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the box has arrived — only its lines can change",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockArrivedLinesOnly{RestockArrivedLinesOnly: &inventoryv1.RestockArrivedLinesOnlyError{}}},
		},
		{
			name: "restock_line_removed",
			err:  restockLineRemoved(namedRefusal(errRestockLineRemoved, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the box has arrived — a line can be added, not removed",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockLineRemoved{RestockLineRemoved: &inventoryv1.RestockLineRemovedError{}}},
		},
		{
			name: "restock_arrived_supplier_locked",
			err:  restockArrivedSupplierLocked(namedRefusal(errRestockArrivedSupplierLocked, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the box has arrived — a stored line keeps its supplier and store",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockArrivedSupplierLocked{RestockArrivedSupplierLocked: &inventoryv1.RestockArrivedSupplierLockedError{}}},
		},
		{
			name: "restock_count_incomplete",
			err:  restockCountIncomplete(namedRefusal(errRestockCountIncomplete, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "every line of the request must be counted exactly once",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockCountIncomplete{RestockCountIncomplete: &inventoryv1.RestockCountIncompleteError{}}},
		},
		{
			name: "restock_over_count",
			err:  restockOverCount(namedRefusal(errRestockOverCount, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "more arrived than ordered — ask the selling team to add them",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockOverCount{RestockOverCount: &inventoryv1.RestockOverCountError{}}},
		},
		{
			name: "restock_broken_over_received",
			err:  restockBrokenOverReceived(namedRefusal(errRestockBrokenOverReceived, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "broken cannot be more than received",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockBrokenOverReceived{RestockBrokenOverReceived: &inventoryv1.RestockBrokenOverReceivedError{}}},
		},
		{
			name: "restock_line_no_place",
			err:  restockLineNoPlace(namedRefusal(errRestockLineNoPlace, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a line with good units must say which placement they went to",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockLineNoPlace{RestockLineNoPlace: &inventoryv1.RestockLineNoPlaceError{}}},
		},
		{
			name: "restock_placement_mismatch",
			err:  restockPlacementMismatch(namedRefusal(errRestockPlacementMismatch, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "the placements must add up to the good units",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockPlacementMismatch{RestockPlacementMismatch: &inventoryv1.RestockPlacementMismatchError{}}},
		},
		{
			name: "restock_placement_duplicate",
			err:  restockPlacementDuplicate(namedRefusal(errRestockPlacementDuplicate, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a line may name each placement only once",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockPlacementDuplicate{RestockPlacementDuplicate: &inventoryv1.RestockPlacementDuplicateError{}}},
		},
		{
			name: "restock_product_twice",
			err:  restockProductTwice(namedRefusal(errRestockProductTwice, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a restock lists each product once",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockProductTwice{RestockProductTwice: &inventoryv1.RestockProductTwiceError{}}},
		},
		{
			name: "restock_product_not_owned",
			err:  restockProductNotOwned(namedRefusal(errRestockProductNotOwned, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a restock carries only the team's own products",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockProductNotOwned{RestockProductNotOwned: &inventoryv1.RestockProductNotOwnedError{ProductId: 11}}},
		},
		{
			name: "restock_account_required",
			err:  restockAccountRequired(namedRefusal(errRestockAccountRequired, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "the restock must name the account that paid",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockAccountRequired{RestockAccountRequired: &inventoryv1.RestockAccountRequiredError{}}},
		},
		{
			name: "restock_store_without_supplier",
			err:  restockStoreWithoutSupplier(namedRefusal(errRestockStoreWithoutSupplier, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a line naming a store must name its supplier",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockStoreWithoutSupplier{RestockStoreWithoutSupplier: &inventoryv1.RestockStoreWithoutSupplierError{}}},
		},
		{
			name: "restock_store_not_the_suppliers",
			err:  restockStoreNotTheSuppliers(namedRefusal(errRestockStoreNotTheSuppliers, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "the store does not belong to the line's supplier",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockStoreNotTheSuppliers{RestockStoreNotTheSuppliers: &inventoryv1.RestockStoreNotTheSuppliersError{}}},
		},
		{
			name: "restock_expiry_invalid",
			err:  restockExpiryInvalid(namedRefusal(errRestockExpiryInvalid, &inventoryv1.RestockExpiryInvalidError{Expiry: "2026-02-30"})),
			code: connect.CodeInvalidArgument,
			msg:  "the expiry is not a day on the calendar",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockExpiryInvalid{RestockExpiryInvalid: &inventoryv1.RestockExpiryInvalidError{Expiry: "2026-02-30"}}},
		},
		{
			name: "restock_note_empty",
			err:  restockNoteEmpty(namedRefusal(errRestockNoteEmpty, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "the note is empty",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockNoteEmpty{RestockNoteEmpty: &inventoryv1.RestockNoteEmptyError{}}},
		},
		{
			name: "restock_no_label_photo",
			err:  restockNoLabelPhoto(namedRefusal(errRestockNoReceiptPhoto, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "this restock has no label photo",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockNoLabelPhoto{RestockNoLabelPhoto: &inventoryv1.RestockNoLabelPhotoError{}}},
		},
		{
			name: "account_not_active",
			err:  accountNotActive(namedRefusal(fmt.Errorf("account #15 is %w", errAccountNotActive), &inventoryv1.AccountNotActiveError{Reason: inventoryv1.AccountNotActiveReason_ACCOUNT_NOT_ACTIVE_REASON_ARCHIVED})),
			code: connect.CodeFailedPrecondition,
			msg:  "account #15 is not one of the team's active accounts",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_AccountNotActive{AccountNotActive: &inventoryv1.AccountNotActiveError{AccountId: 15, AccountName: "BCA", Reason: inventoryv1.AccountNotActiveReason_ACCOUNT_NOT_ACTIVE_REASON_ARCHIVED}}},
		},
		{
			name: "restock_tag_not_found",
			err:  restockTagNotFound(namedRefusal(errTagMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "tag not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockTagNotFound{RestockTagNotFound: &inventoryv1.RestockTagNotFoundError{}}},
		},
		{
			name: "restock_tag_name_empty",
			err:  restockTagNameEmpty(namedRefusal(errTagNameEmpty, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a tag needs a name",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockTagNameEmpty{RestockTagNameEmpty: &inventoryv1.RestockTagNameEmptyError{}}},
		},
		{
			name: "restock_tag_not_system",
			err:  restockTagNotSystem(namedRefusal(errTagNotSystem, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a custom tag goes on and comes off as any tag does — this is for system tags",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockTagNotSystem{RestockTagNotSystem: &inventoryv1.RestockTagNotSystemError{}}},
		},
		{
			name: "restock_tag_name_taken",
			err:  restockTagNameTaken(namedRefusal(errTagNameTaken, nil)),
			code: connect.CodeAlreadyExists,
			msg:  "another tag already carries this name",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockTagNameTaken{RestockTagNameTaken: &inventoryv1.RestockTagNameTakenError{}}},
		},
		{
			name: "restock_tag_app_owned",
			err:  restockTagAppOwned(namedRefusal(errTagAppOwned, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "the app puts this tag on — nobody puts it on, takes it off, renames or deletes it by hand",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockTagAppOwned{RestockTagAppOwned: &inventoryv1.RestockTagAppOwnedError{}}},
		},
		{
			name: "count_reason_missing",
			err:  countReasonMissing(namedRefusal(errCountReasonMissing, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a received-count correction needs a reason",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountReasonMissing{CountReasonMissing: &inventoryv1.CountReasonMissingError{}}},
		},
		{
			name: "count_line_twice",
			err:  countLineTwice(namedRefusal(errCountLineTwice, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "lines: a line is corrected at most once per correction",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountLineTwice{CountLineTwice: &inventoryv1.CountLineTwiceError{}}},
		},
		{
			name: "count_line_unknown",
			err:  countLineUnknown(namedRefusal(errCountLineUnknown, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "lines: not a line of this restock or transfer",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountLineUnknown{CountLineUnknown: &inventoryv1.CountLineUnknownError{}}},
		},
		{
			name: "count_no_change",
			err:  countNoChange(namedRefusal(errCountNoChange, &inventoryv1.CountNoChangeError{Received: 5})),
			code: connect.CodeInvalidArgument,
			msg:  "nothing to correct",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountNoChange{CountNoChange: &inventoryv1.CountNoChangeError{ProductId: 11, ProductName: "Kopi", Received: 5}}},
		},
		{
			name: "count_below_broken",
			err:  countBelowBroken(namedRefusal(errCountBelowBroken, &inventoryv1.CountBelowBrokenError{Broken: 2})),
			code: connect.CodeInvalidArgument,
			msg:  "the real count is below the broken units",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountBelowBroken{CountBelowBroken: &inventoryv1.CountBelowBrokenError{ProductId: 11, ProductName: "Kopi", Broken: 2}}},
		},
		{
			name: "count_over_line",
			err:  countOverLine(namedRefusal(errCountOverLine, &inventoryv1.CountOverLineError{LineCount: 10})),
			code: connect.CodeInvalidArgument,
			msg:  "the real count is above what the line says",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountOverLine{CountOverLine: &inventoryv1.CountOverLineError{ProductId: 11, ProductName: "Kopi", LineCount: 10}}},
		},
		{
			name: "count_not_accepted",
			err:  countNotAccepted(namedRefusal(errCountNotAccepted, &inventoryv1.CountNotAcceptedError{RestockStatus: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ONGOING})),
			code: connect.CodeFailedPrecondition,
			msg:  "only an accepted stock-in's received count is corrected",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountNotAccepted{CountNotAccepted: &inventoryv1.CountNotAcceptedError{RestockStatus: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ONGOING}}},
		},
		{
			name: "count_stale",
			err:  countStale(namedRefusal(errCountStale, &inventoryv1.CountStaleError{Received: 5, Expected: 4})),
			code: connect.CodeFailedPrecondition,
			msg:  "the line's received count changed since the form opened",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountStale{CountStale: &inventoryv1.CountStaleError{ProductId: 11, ProductName: "Kopi", Received: 5, Expected: 4}}},
		},
		{
			name: "count_over_batch",
			err:  countOverBatch(namedRefusal(inventory_mutations.ErrCountOverBatch, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "more units out than the batch still holds",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountOverBatch{CountOverBatch: &inventoryv1.CountOverBatchError{}}},
		},
		{
			name: "count_over_rack",
			err:  countOverRack(namedRefusal(inventory_mutations.ErrCountOverRack, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "more units out than the rack holds",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountOverRack{CountOverRack: &inventoryv1.CountOverRackError{}}},
		},
		{
			name: "transfer_not_found",
			err:  transferNotFound(namedRefusal(errTransferMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "warehouse transfer not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferNotFound{TransferNotFound: &inventoryv1.TransferNotFoundError{}}},
		},
		{
			name: "transfer_wrong_status",
			err:  transferWrongStatus(namedRefusal(errTransferWrongStatus, &inventoryv1.TransferWrongStatusError{Status: inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_CREATED, Allowed: []inventoryv1.WarehouseTransferStatus{inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_SHIPPED, inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED}})),
			code: connect.CodeFailedPrecondition,
			msg:  "the transfer is not in a status that allows this",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferWrongStatus{TransferWrongStatus: &inventoryv1.TransferWrongStatusError{Status: inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_CREATED, Allowed: []inventoryv1.WarehouseTransferStatus{inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_SHIPPED, inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED}}}},
		},
		{
			name: "transfer_to_itself",
			err:  transferToItself(namedRefusal(errTransferToItself, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a transfer never goes to its own warehouse",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferToItself{TransferToItself: &inventoryv1.TransferToItselfError{}}},
		},
		{
			name: "transfer_product_twice",
			err:  transferProductTwice(namedRefusal(errTransferProductTwice, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a product appears once per transfer",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferProductTwice{TransferProductTwice: &inventoryv1.TransferProductTwiceError{}}},
		},
		{
			name: "transfer_product_not_owned",
			err:  transferProductNotOwned(namedRefusal(errTransferProductNotOwned, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a transfer carries only the team's own products",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferProductNotOwned{TransferProductNotOwned: &inventoryv1.TransferProductNotOwnedError{ProductId: 11}}},
		},
		{
			name: "transfer_account_required",
			err:  transferAccountRequired(namedRefusal(errTransferAccountRequired, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "finance_account_id: required when shipment_cost is above 0",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferAccountRequired{TransferAccountRequired: &inventoryv1.TransferAccountRequiredError{}}},
		},
		{
			name: "transfer_count_every_line",
			err:  transferCountEveryLine(namedRefusal(errTransferCountEveryLine, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "lines: every line must be counted exactly once",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferCountEveryLine{TransferCountEveryLine: &inventoryv1.TransferCountEveryLineError{}}},
		},
		{
			name: "transfer_count_invalid",
			err:  transferCountInvalid(namedRefusal(errTransferCountInvalid, &inventoryv1.TransferCountInvalidError{Reason: inventoryv1.TransferCountInvalidReason_TRANSFER_COUNT_INVALID_REASON_OVER_SENT, Received: 6, Sent: 5, Broken: 1, Good: 5, Placed: 4})),
			code: connect.CodeInvalidArgument,
			msg:  "a counted line does not add up",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferCountInvalid{TransferCountInvalid: &inventoryv1.TransferCountInvalidError{ProductId: 11, ProductName: "Kopi", Reason: inventoryv1.TransferCountInvalidReason_TRANSFER_COUNT_INVALID_REASON_OVER_SENT, Received: 6, Sent: 5, Broken: 1, Good: 5, Placed: 4}}},
		},
		{
			name: "transfer_no_label_photo",
			err:  transferNoLabelPhoto(namedRefusal(errTransferNoLabelPhoto, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "this transfer has no label photo",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferNoLabelPhoto{TransferNoLabelPhoto: &inventoryv1.TransferNoLabelPhotoError{}}},
		},
		{
			name: "custom_shipment_not_found",
			err:  customShipmentNotFound(namedRefusal(errCustomShipmentMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "custom shipment not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentNotFound{CustomShipmentNotFound: &inventoryv1.CustomShipmentNotFoundError{}}},
		},
		{
			name: "custom_shipment_restock_not_found",
			err:  customShipmentRestockNotFound(namedRefusal(errCustomShipmentRestockMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "restock not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentRestockNotFound{CustomShipmentRestockNotFound: &inventoryv1.CustomShipmentRestockNotFoundError{}}},
		},
		{
			name: "custom_shipment_key_used",
			err:  customShipmentKeyUsed(namedRefusal(errCustomShipmentKeyUsed, nil)),
			code: connect.CodeAlreadyExists,
			msg:  "idempotency_key: already used by another custom shipment of the team",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentKeyUsed{CustomShipmentKeyUsed: &inventoryv1.CustomShipmentKeyUsedError{}}},
		},
		{
			name: "custom_shipment_not_received",
			err:  customShipmentNotReceived(namedRefusal(errCustomShipmentNotReceived, &inventoryv1.CustomShipmentNotReceivedError{RestockStatus: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ONGOING})),
			code: connect.CodeFailedPrecondition,
			msg:  "only a received restock's broken units can be sent back",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentNotReceived{CustomShipmentNotReceived: &inventoryv1.CustomShipmentNotReceivedError{RestockStatus: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ONGOING}}},
		},
		{
			name: "custom_shipment_account_needed",
			err:  customShipmentAccountNeeded(namedRefusal(errCustomShipmentAccountNeeded, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "finance_account_id: required when the selling team pays the courier",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentAccountNeeded{CustomShipmentAccountNeeded: &inventoryv1.CustomShipmentAccountNeededError{}}},
		},
		{
			name: "custom_shipment_warehouse_pays",
			err:  customShipmentWarehousePays(namedRefusal(errCustomShipmentWarehousePays, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a courier the warehouse pays names no account and no cost at create — the warehouse types the cost at the handover",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentWarehousePays{CustomShipmentWarehousePays: &inventoryv1.CustomShipmentWarehousePaysError{}}},
		},
		{
			name: "custom_shipment_sample_shape",
			err:  customShipmentSampleShape(namedRefusal(errCustomShipmentSampleShape, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a sample names its warehouse and products — never a restock or a restock line",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentSampleShape{CustomShipmentSampleShape: &inventoryv1.CustomShipmentSampleShapeError{}}},
		},
		{
			name: "custom_shipment_reship_shape",
			err:  customShipmentReshipShape(namedRefusal(errCustomShipmentReshipShape, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a reship names its restock and that restock's lines",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentReshipShape{CustomShipmentReshipShape: &inventoryv1.CustomShipmentReshipShapeError{}}},
		},
		{
			name: "custom_shipment_line_twice",
			err:  customShipmentLineTwice(namedRefusal(errCustomShipmentLineTwice, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a product or a restock line appears once per custom shipment",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentLineTwice{CustomShipmentLineTwice: &inventoryv1.CustomShipmentLineTwiceError{}}},
		},
		{
			name: "custom_shipment_not_owned",
			err:  customShipmentNotOwned(namedRefusal(errCustomShipmentNotOwned, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a sample carries only the team's own products",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentNotOwned{CustomShipmentNotOwned: &inventoryv1.CustomShipmentNotOwnedError{ProductId: 11}}},
		},
		{
			name: "custom_shipment_wrong_warehouse",
			err:  customShipmentWrongWarehouse(namedRefusal(errCustomShipmentWrongWarehouse, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a reship ships from its restock's warehouse",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentWrongWarehouse{CustomShipmentWrongWarehouse: &inventoryv1.CustomShipmentWrongWarehouseError{}}},
		},
		{
			name: "custom_shipment_line_unknown",
			err:  customShipmentLineUnknown(namedRefusal(errCustomShipmentLineUnknown, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a line names a restock line that is not this restock's, or another product",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentLineUnknown{CustomShipmentLineUnknown: &inventoryv1.CustomShipmentLineUnknownError{LineId: 13}}},
		},
		{
			name: "custom_shipment_two_suppliers",
			err:  customShipmentTwoSuppliers(namedRefusal(errCustomShipmentTwoSuppliers, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "one custom shipment goes to one supplier — these lines name different suppliers",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentTwoSuppliers{CustomShipmentTwoSuppliers: &inventoryv1.CustomShipmentTwoSuppliersError{}}},
		},
		{
			name: "custom_shipment_wrong_status",
			err:  customShipmentWrongStatus(namedRefusal(errCustomShipmentWrongStatus, &inventoryv1.CustomShipmentWrongStatusError{Status: inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_PICKED, Allowed: []inventoryv1.CustomShipmentStatus{inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_REQUESTED}})),
			code: connect.CodeFailedPrecondition,
			msg:  "custom shipment is in the wrong status for this",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentWrongStatus{CustomShipmentWrongStatus: &inventoryv1.CustomShipmentWrongStatusError{Status: inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_PICKED, Allowed: []inventoryv1.CustomShipmentStatus{inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_REQUESTED}}}},
		},
		{
			name: "custom_shipment_team_pays_not",
			err:  customShipmentTeamPaysNot(namedRefusal(errCustomShipmentTeamPaysNot, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "only a courier the selling team pays has an account and a cost to edit — the warehouse types its own cost at the handover",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentTeamPaysNot{CustomShipmentTeamPaysNot: &inventoryv1.CustomShipmentTeamPaysNotError{}}},
		},
		{
			name: "not_a_requested_parcel_sample",
			err:  notARequestedParcelSample(namedRefusal(inventory_mutations.ErrNotARequestedParcelSample, inventory_mutations.ParcelSampleFacts{ShipmentID: 21, Kind: models.CustomShipmentSample, Status: models.CustomShipmentPicked, TransactionID: 22, TeamID: 23, WarehouseID: 24})),
			code: connect.CodeFailedPrecondition,
			msg:  "only a requested custom shipment's sample take is undone",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NotARequestedParcelSample{NotARequestedParcelSample: &inventoryv1.NotARequestedParcelSampleError{CustomShipmentId: 21, Kind: inventoryv1.CustomShipmentKind_CUSTOM_SHIPMENT_KIND_SAMPLE, Status: inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_PICKED, TransactionId: 22, TeamId: 23, WarehouseId: 24}}},
		},
		{
			name: "custom_shipment_cost_needed",
			err:  customShipmentCostNeeded(namedRefusal(errCustomShipmentCostNeeded, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "shipping_cost: required — the warehouse pays this courier, so type what it paid (0 if nothing)",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentCostNeeded{CustomShipmentCostNeeded: &inventoryv1.CustomShipmentCostNeededError{}}},
		},
		{
			name: "custom_shipment_cost_refused",
			err:  customShipmentCostRefused(namedRefusal(errCustomShipmentCostRefused, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "shipping_cost: the selling team pays this courier — the warehouse types no cost",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentCostRefused{CustomShipmentCostRefused: &inventoryv1.CustomShipmentCostRefusedError{}}},
		},
		{
			name: "missing_line_unknown",
			err:  missingLineUnknown(namedRefusal(errCustomShipmentMissingLineUnknown, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a goods-missing line names a line that is not this parcel's",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingLineUnknown{MissingLineUnknown: &inventoryv1.MissingLineUnknownError{LineId: 13}}},
		},
		{
			name: "missing_line_twice",
			err:  missingLineTwice(namedRefusal(errCustomShipmentMissingLineTwice, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a goods-missing note names a line and rack once",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingLineTwice{MissingLineTwice: &inventoryv1.MissingLineTwiceError{LineId: 13, RackId: 14}}},
		},
		{
			name: "missing_rack",
			err:  missingRack(namedRefusal(errCustomShipmentMissingRack, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a goods-missing line names a rack this line's take did not draw from",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingRack{MissingRack: &inventoryv1.MissingRackError{LineId: 13, RackId: 14}}},
		},
		{
			name: "missing_reship_rack",
			err:  missingReshipRack(namedRefusal(errCustomShipmentMissingReshipRack, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a reship's broken units were never on a rack — its lines name none",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingReshipRack{MissingReshipRack: &inventoryv1.MissingReshipRackError{LineId: 13}}},
		},
		{
			name: "missing_too_many",
			err:  missingTooMany(namedRefusal(errCustomShipmentMissingTooMany, &inventoryv1.MissingTooManyError{Missing: 3, There: 2})),
			code: connect.CodeInvalidArgument,
			msg:  "more missing than the parcel holds there",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingTooMany{MissingTooMany: &inventoryv1.MissingTooManyError{LineId: 13, ProductId: 11, RackId: 14, Missing: 3, There: 2}}},
		},
		{
			name: "inbound_only",
			err:  inboundOnly(namedRefusal(errInboundOnly, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "only an inbound parcel (a supplier's reshipping) is moved this way",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_InboundOnly{InboundOnly: &inventoryv1.InboundOnlyError{}}},
		},
		{
			name: "inbound_line_unknown",
			err:  inboundLineUnknown(namedRefusal(errInboundLineUnknown, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a line names an item that is not this parcel's",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_InboundLineUnknown{InboundLineUnknown: &inventoryv1.InboundLineUnknownError{}}},
		},
		{
			name: "inbound_line_twice",
			err:  inboundLineTwice(namedRefusal(errInboundLineTwice, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a parcel line appears once",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_InboundLineTwice{InboundLineTwice: &inventoryv1.InboundLineTwiceError{}}},
		},
		{
			name: "inbound_count_missing",
			err:  inboundCountMissing(namedRefusal(errInboundCountMissing, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "every line of the parcel is counted at Terima",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_InboundCountMissing{InboundCountMissing: &inventoryv1.InboundCountMissingError{}}},
		},
		{
			name: "inbound_over_count",
			err:  inboundOverCount(namedRefusal(errInboundOverCount, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "more in the box than the line says — the seller's line says what the supplier sent",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_InboundOverCount{InboundOverCount: &inventoryv1.InboundOverCountError{}}},
		},
		{
			name: "inbound_broken_over_received",
			err:  inboundBrokenOverReceived(namedRefusal(errInboundBrokenOverRecv, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "broken: at most what was received",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_InboundBrokenOverReceived{InboundBrokenOverReceived: &inventoryv1.InboundBrokenOverReceivedError{}}},
		},
		{
			name: "inbound_no_rack",
			err:  inboundNoRack(namedRefusal(errInboundNoRack, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "rack_id: the good units go on a rack of this warehouse",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_InboundNoRack{InboundNoRack: &inventoryv1.InboundNoRackError{}}},
		},
		{
			name: "custom_shipment_tag_not_found",
			err:  customShipmentTagNotFound(namedRefusal(errCustomShipmentTagMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "custom shipment tag not found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentTagNotFound{CustomShipmentTagNotFound: &inventoryv1.CustomShipmentTagNotFoundError{}}},
		},
		{
			name: "custom_shipment_tag_name_empty",
			err:  customShipmentTagNameEmpty(namedRefusal(errCustomShipmentTagNameEmpty, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a tag needs a name",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentTagNameEmpty{CustomShipmentTagNameEmpty: &inventoryv1.CustomShipmentTagNameEmptyError{}}},
		},
		{
			name: "custom_shipment_tag_not_system",
			err:  customShipmentTagNotSystem(namedRefusal(errCustomShipmentTagNotSystem, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a custom tag goes on and comes off as any tag does — this is for system tags",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentTagNotSystem{CustomShipmentTagNotSystem: &inventoryv1.CustomShipmentTagNotSystemError{}}},
		},
		{
			name: "custom_shipment_tag_name_taken",
			err:  customShipmentTagNameTaken(namedRefusal(errCustomShipmentTagNameTaken, nil)),
			code: connect.CodeAlreadyExists,
			msg:  "another custom shipment tag already carries this name",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentTagNameTaken{CustomShipmentTagNameTaken: &inventoryv1.CustomShipmentTagNameTakenError{}}},
		},
		{
			name: "custom_shipment_tag_app_owned",
			err:  customShipmentTagAppOwned(namedRefusal(errCustomShipmentTagAppOwned, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "this tag is the app's own — it is never put on, taken off, renamed or deleted by hand",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentTagAppOwned{CustomShipmentTagAppOwned: &inventoryv1.CustomShipmentTagAppOwnedError{}}},
		},
		{
			name: "resolution_key_used",
			err:  resolutionKeyUsed(namedRefusal(errResolutionKeyUsed, nil)),
			code: connect.CodeAlreadyExists,
			msg:  "idempotency_key: already used by another resolution of this restock",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ResolutionKeyUsed{ResolutionKeyUsed: &inventoryv1.ResolutionKeyUsedError{}}},
		},
		{
			name: "resolution_parcel_not_found",
			err:  resolutionParcelNotFound(namedRefusal(errResolutionParcelMissing, nil)),
			code: connect.CodeNotFound,
			msg:  "custom shipment not found — a return links an outbound reship of this restock",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ResolutionParcelNotFound{ResolutionParcelNotFound: &inventoryv1.ResolutionParcelNotFoundError{}}},
		},
		{
			name: "resolution_not_a_problem",
			err:  resolutionNotAProblem(namedRefusal(errResolutionNotAProblem, &inventoryv1.ResolutionNotAProblemError{RestockStatus: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ONGOING})),
			code: connect.CodeFailedPrecondition,
			msg:  "only a received restock carrying a problem tag (Barang kurang / Barang rusak), a settled one, or a lost one takes resolutions",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ResolutionNotAProblem{ResolutionNotAProblem: &inventoryv1.ResolutionNotAProblemError{RestockStatus: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ONGOING}}},
		},
		{
			name: "resolution_return_on_lost",
			err:  resolutionReturnOnLost(namedRefusal(errResolutionReturnOnLost, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "a lost restock takes no return — nothing arrived to send back",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ResolutionReturnOnLost{ResolutionReturnOnLost: &inventoryv1.ResolutionReturnOnLostError{}}},
		},
		{
			name: "resolution_parcel_taken",
			err:  resolutionParcelTaken(namedRefusal(errResolutionParcelTaken, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "this reship is already a resolution of the restock",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ResolutionParcelTaken{ResolutionParcelTaken: &inventoryv1.ResolutionParcelTakenError{}}},
		},
		{
			name: "resolution_parcel_dead",
			err:  resolutionParcelDead(namedRefusal(errResolutionParcelDead, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "a cancelled reship cannot be a return",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ResolutionParcelDead{ResolutionParcelDead: &inventoryv1.ResolutionParcelDeadError{}}},
		},
		{
			name: "restock_already_settled",
			err:  restockAlreadySettled(namedRefusal(errRestockAlreadySettled, nil)),
			code: connect.CodeFailedPrecondition,
			msg:  "this restock is already settled",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockAlreadySettled{RestockAlreadySettled: &inventoryv1.RestockAlreadySettledError{}}},
		},
		{
			name: "resolution_shape_invalid",
			err:  resolutionShapeInvalid(namedRefusal(errResolutionShape, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a refund names its amount and account; a return its outbound reship; a reshipping its inbound parcel — and nothing of the others",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ResolutionShapeInvalid{ResolutionShapeInvalid: &inventoryv1.ResolutionShapeInvalidError{}}},
		},
		{
			name: "reshipping_not_owned",
			err:  reshippingNotOwned(namedRefusal(errReshippingNotOwned, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a reshipping carries only the team's own products",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReshippingNotOwned{ReshippingNotOwned: &inventoryv1.ReshippingNotOwnedError{ProductId: 11}}},
		},
		{
			name: "reshipping_line_twice",
			err:  reshippingLineTwice(namedRefusal(errReshippingLineTwice, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "a product appears once per reshipping",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReshippingLineTwice{ReshippingLineTwice: &inventoryv1.ReshippingLineTwiceError{}}},
		},
		{
			name: "reshipping_supplier_invalid",
			err:  reshippingSupplierInvalid(namedRefusal(errReshippingSupplier, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "supplier_id: the reshipping's supplier must be one a line of the restock names",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReshippingSupplierInvalid{ReshippingSupplierInvalid: &inventoryv1.ReshippingSupplierInvalidError{}}},
		},
		{
			name: "stock_search_too_short",
			err:  stockSearchTooShort(namedRefusal(errWarehouseStockListShort, nil)),
			code: connect.CodeInvalidArgument,
			msg:  "type at least 2 characters of a product's name or code, or clear the search",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_StockSearchTooShort{StockSearchTooShort: &inventoryv1.StockSearchTooShortError{}}},
		},
		{
			name: "stock_on_opname",
			err:  stockOnOpname(&inventory_ledgers.CountedError{CountLock: lock("Ani")}),
			code: connect.CodeFailedPrecondition,
			msg: "product 7 on rack A-01 is being counted — count #31, started by Ani at 2026-12-22 10:15 WIB; " +
				"it is released when the count is finalized or cancelled",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_StockOnOpname{
				StockOnOpname: &inventoryv1.StockOnOpnameError{
					ProductId: 7, ProductName: "Kopi", RackCode: "A-01", CountingSessionId: 31, StartedBy: "Ani",
					StartedAt: timestamppb.New(started), StartedById: 5,
				},
			}},
		},
		{
			name: "stock_on_opname (no name read)",
			err:  stockOnOpname(&inventory_ledgers.CountedError{CountLock: lock("")}),
			code: connect.CodeFailedPrecondition,
			msg: "product 7 on rack A-01 is being counted — count #31, started by user #5 at 2026-12-22 10:15 WIB; " +
				"it is released when the count is finalized or cancelled",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_StockOnOpname{
				StockOnOpname: &inventoryv1.StockOnOpnameError{
					ProductId: 7, ProductName: "Kopi", RackCode: "A-01", CountingSessionId: 31,
					StartedAt: timestamppb.New(started), StartedById: 5,
				},
			}},
		},
		{
			name: "rack_on_opname",
			err: rackOnOpname(&inventory_ledgers.RackCountedError{
				SessionID: 31, StartedByID: 5, StartedAt: started, PlacementCode: "A-01", StartedByName: "Ani",
			}),
			code: connect.CodeFailedPrecondition,
			msg: "rack A-01 is held by a stock count — count #31, started by Ani at 2026-12-22 10:15 WIB; " +
				"delete it after the count is finalized or cancelled",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RackOnOpname{
				RackOnOpname: &inventoryv1.RackOnOpnameError{
					RackCode: "A-01", CountingSessionId: 31, StartedBy: "Ani", StartedAt: timestamppb.New(started), StartedById: 5,
				},
			}},
		},
		{
			name: "lines_on_opname",
			err: linesOnOpname(&inventory_mutations.CountedLinesError{Lines: []inventory_mutations.CountedLine{
				{ProductID: 7, Wanted: 5, Free: 2, Lock: lock("")},
			}}),
			code: connect.CodeFailedPrecondition,
			msg: "1 line(s) need units a stock count holds: product 7 wants 5, 2 on racks no count holds — the rest is held " +
				"on rack A-01 by count #31, started by user #5 at 2026-12-22 10:15 WIB; they are released when the count is " +
				"finalized or cancelled",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_LinesOnOpname{
				LinesOnOpname: &inventoryv1.LinesOnOpnameError{Lines: []*inventoryv1.LineOnOpname{{
					ProductId: 7, ProductName: "Kopi", Wanted: 5, Free: 2, RackCode: "A-01", CountingSessionId: 31,
					StartedAt: timestamppb.New(started), StartedById: 5,
				}}},
			}},
		},
		{
			name: "opname_active_exists",
			err: opnameActiveExists(fmt.Errorf("%w: count #31, started by Ani at 2026-12-22 10:15 WIB", errOpnameActiveExists),
				activeCount(), "Ani"),
			code: connect.CodeFailedPrecondition,
			msg:  "another count of this warehouse is active: count #31, started by Ani at 2026-12-22 10:15 WIB",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameActiveExists{
				OpnameActiveExists: &inventoryv1.OpnameActiveExistsError{
					CountingSessionId: 31, StartedBy: "Ani", StartedAt: timestamppb.New(started), StartedById: 5,
				},
			}},
		},
		{
			name: "opname_active_exists (the count not read)",
			err:  opnameActiveExists(errOpnameActiveExists, nil, ""),
			code: connect.CodeFailedPrecondition,
			msg:  "another count of this warehouse is active",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OpnameActiveExists{
				OpnameActiveExists: &inventoryv1.OpnameActiveExistsError{},
			}},
		},
		{
			name: "order_transaction_refused (KEY_USED)",
			err:  orderTransactionRefused(connect.CodeAlreadyExists, keyUsed, nil),
			code: connect.CodeAlreadyExists,
			msg:  "order transaction refused: " + keyUsed.String(),
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderTransactionRefused{
				OrderTransactionRefused: &inventoryv1.OrderTransactionRefusedError{Reason: keyUsed},
			}},
		},
		{
			name: "order_transaction_refused (BEING_COUNTED, why)",
			err: orderTransactionRefusedBecause(connect.CodeFailedPrecondition, beingCounted,
				[]*inventoryv1.OrderTransactionRefusedLine{{ProductId: 7, Wanted: 5, Available: 2, CountingSessionId: 31}},
				errors.New("the count holds it")),
			code: connect.CodeFailedPrecondition,
			msg:  "order transaction refused: " + beingCounted.String() + " — the count holds it",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderTransactionRefused{
				OrderTransactionRefused: &inventoryv1.OrderTransactionRefusedError{
					Reason: beingCounted,
					Lines:  []*inventoryv1.OrderTransactionRefusedLine{{ProductId: 7, Wanted: 5, Available: 2, CountingSessionId: 31}},
				},
			}},
		},
		{
			name: "not_enough_stock",
			err:  notEnoughStock(&inventory_ledgers.NotEnoughStockError{ProductID: 7, Wanted: 5, Available: 3}),
			code: connect.CodeFailedPrecondition,
			msg:  "product 7: 5 wanted, 3 held",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NotEnoughStock{
				NotEnoughStock: &inventoryv1.NotEnoughStockError{ProductId: 7, Wanted: 5, Available: 3},
			}},
		},
		{
			name: "rack_short",
			err:  rackShort(&inventory_ledgers.NotEnoughStockError{ProductID: 7, Wanted: 5, Available: 3}),
			code: connect.CodeFailedPrecondition,
			msg:  "product 7: 5 wanted, the rack holds 3",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RackShort{
				RackShort: &inventoryv1.RackShortError{ProductId: 7, Wanted: 5, Available: 3},
			}},
		},
		{
			name: "transfer_short",
			err:  transferShort(short),
			code: connect.CodeFailedPrecondition,
			msg:  "not enough stock at the sending warehouse: product 7 wants 5, holds 3; product 8 wants 2, holds 0;",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferShort{
				TransferShort: &inventoryv1.TransferShortError{Lines: shortWant},
			}},
		},
		{
			name: "custom_shipment_short",
			err:  customShipmentShort(short),
			code: connect.CodeFailedPrecondition,
			msg:  "not enough stock in the warehouse: product 7 wants 5, holds 3; product 8 wants 2, holds 0;",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentShort{
				CustomShipmentShort: &inventoryv1.CustomShipmentShortError{Lines: shortWant},
			}},
		},
		{
			name: "reship_short",
			err: reshipShort(&ReshipShortError{Lines: []ReshipShortLine{
				{RestockItemID: 41, ProductID: 7, Wanted: 5, Broken: 3, AlreadySent: 1, NotFound: 1},
			}}),
			code: connect.CodeFailedPrecondition,
			msg: "more than the restock line's broken units left to send back: line 41 (product 7) wants 5, 3 broken, " +
				"1 already on a live reship, 1 noted not found on a cancelled one;",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReshipShort{
				ReshipShort: &inventoryv1.ReshipShortError{Lines: []*inventoryv1.ReshipShortLine{{
					RestockItemId: 41, ProductId: 7, Wanted: 5, Broken: 3, AlreadySent: 1, NotFound: 1,
				}}},
			}},
		},
		{
			name: "found_never_stocked_here",
			err:  foundNeverStockedHere(&neverStockedHereError{productID: 7, product: "Kopi", teamID: 3}),
			code: connect.CodeFailedPrecondition,
			msg:  "Kopi was never stocked here for team #3 — bring it in by restock",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundNeverStockedHere{
				FoundNeverStockedHere: &inventoryv1.FoundNeverStockedHereError{ProductId: 7, ProductName: "Kopi", TeamId: 3},
			}},
		},
		{
			name: "found_order_not_lost",
			err:  foundOrderNotLost(&foundOrderNotLostError{orderID: 12, status: "shipped"}),
			code: connect.CodeFailedPrecondition,
			msg: "order #12 is shipped, not lost — only a lost order's parcel comes back as a found; " +
				"a live one comes back as its return",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundOrderNotLost{
				FoundOrderNotLost: &inventoryv1.FoundOrderNotLostError{OrderId: 12, OrderStatus: "shipped"},
			}},
		},
		{
			name: "found_order_other_team",
			err:  foundOrderOtherTeam(&foundOrderTeamError{orderID: 12, orderTeamID: 4, product: "Kopi", productTeamID: 3}),
			code: connect.CodeFailedPrecondition,
			msg:  "Kopi is team #3's and order #12 is team #4's — a found names only its own team's lost order",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_FoundOrderOtherTeam{
				FoundOrderOtherTeam: &inventoryv1.FoundOrderOtherTeamError{
					OrderId: 12, OrderTeamId: 4, ProductName: "Kopi", ProductTeamId: 3,
				},
			}},
		},
		{
			name: "restock_reference_in_use",
			err:  referenceInUseError(held),
			code: connect.CodeAlreadyExists,
			msg: "a resi or an Order ID of this restock is already on another restock of this team: " +
				"the resi is already on restock #502 (arrived)",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockReferenceInUse{
				RestockReferenceInUse: &inventoryv1.RestockReferenceInUseError{Held: []*inventoryv1.RestockReferenceHeld{{
					Reference: inventoryv1.RestockReference_RESTOCK_REFERENCE_RECEIPT, HolderId: 502,
					HolderStatus: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ARRIVED,
				}}},
			}},
		},
		{
			name: "supplier_goods_group_unknown",
			err:  supplierGoodsGroupUnknown(unknownGroup),
			code: connect.CodeInvalidArgument,
			msg:  "unknown group 99",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_SupplierGoodsGroupUnknown{
				SupplierGoodsGroupUnknown: &inventoryv1.SupplierGoodsGroupUnknownError{Group: 99},
			}},
		},
		{
			name: "metric_field_unknown",
			err:  metricFieldUnknown("warehouse.inventory.v1.ReadyStockMetric", "shelf_value"),
			code: connect.CodeInvalidArgument,
			msg:  "warehouse.inventory.v1.ReadyStockMetric has no field shelf_value",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MetricFieldUnknown{
				MetricFieldUnknown: &inventoryv1.MetricFieldUnknownError{Field: "shelf_value"},
			}},
		},
		{
			name: "metric_value_hidden",
			err:  metricValueHidden("metrics/inventory/ready", "ready_value"),
			code: connect.CodeInvalidArgument,
			msg:  "a warehouse reads metrics/inventory/ready without the goods' value — ready_value cannot be sorted by",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MetricValueHidden{
				MetricValueHidden: &inventoryv1.MetricValueHiddenError{MetricId: "metrics/inventory/ready", Field: "ready_value"},
			}},
		},
		{
			// The generated checks' refusal: the generated MetricData asked for no metric.
			name: "metric_refused",
			err:  noMetric,
			code: connect.CodeInvalidArgument,
			msg:  "no metric asked",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MetricRefused{
				MetricRefused: &analytic_basev1.MetricRefusal{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_NO_METRIC},
			}},
		},
		{
			name: "create_batch_owner_only",
			err:  createBatchOwnerOnly(errCreateBatchOwnerOnly),
			code: connect.CodePermissionDenied,
			msg:  "a created batch is created, edited and cancelled by the selling team's Owner, Root or the Administrator only",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CreateBatchOwnerOnly{CreateBatchOwnerOnly: &inventoryv1.CreateBatchOwnerOnlyError{}}},
		},
		{
			name: "restock_is_created_batch",
			err:  restockIsCreatedBatch(createdBatchHasNoParcel("it is never given up as lost — cancel it instead")),
			code: connect.CodeFailedPrecondition,
			msg:  "a created batch has no parcel: it is never given up as lost — cancel it instead",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockIsCreatedBatch{RestockIsCreatedBatch: &inventoryv1.RestockIsCreatedBatchError{}}},
		},
		{
			name: "created_batch_not_open",
			err:  createdBatchNotOpen(createdBatchNotOpenErr(&models.Restock{Status: restockStatusAccepted})),
			code: connect.CodeFailedPrecondition,
			msg:  "a created batch is edited or cancelled only until the warehouse receives it: this one is accepted",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CreatedBatchNotOpen{CreatedBatchNotOpen: &inventoryv1.CreatedBatchNotOpenError{RestockStatus: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ACCEPTED}}},
		},
		{
			name: "created_batch_no_courier",
			err:  createdBatchNoCourier(errCreatedBatchNoCourier),
			code: connect.CodeInvalidArgument,
			msg:  "a created batch has no courier, so its Terima takes no courier's charge",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CreatedBatchNoCourier{CreatedBatchNoCourier: &inventoryv1.CreatedBatchNoCourierError{}}},
		},
		{
			name: "created_batch_correction_claims",
			err:  createdBatchCorrectionClaims(createdBatchCorrectionClaimsErr(&models.RestockItem{ProductID: 7, Name: "Kaos"})),
			code: connect.CodeFailedPrecondition,
			msg:  "this created batch's line meets a lost unit here — its received count is not corrected; use Sesuaikan Stok",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CreatedBatchCorrectionClaims{CreatedBatchCorrectionClaims: &inventoryv1.CreatedBatchCorrectionClaimsError{ProductId: 7, ProductName: "Kaos"}}},
		},
	}
}

func TestRefusalHelpers(t *testing.T) {
	for _, row := range refusalRows() {
		t.Run(row.name, func(t *testing.T) {
			if connect.CodeOf(row.err) != row.code {
				t.Errorf("code %v, want %v", connect.CodeOf(row.err), row.code)
			}

			var connectErr *connect.Error
			if !errors.As(row.err, &connectErr) {
				t.Fatalf("%v is not a Connect error", row.err)
			}

			if connectErr.Message() != row.msg {
				t.Errorf("message\n %q\nwant\n %q", connectErr.Message(), row.msg)
			}

			got := refusalIn(t, row.err)
			if !proto.Equal(got, row.want) {
				t.Errorf("case\n %v\nwant\n %v", got, row.want)
			}
		})
	}
}

// TestRefusalHelpersCoverEveryCase holds the table to the proto: every case of InventoryServiceError has a row.
func TestRefusalHelpersCoverEveryCase(t *testing.T) {
	seen := map[string]bool{}
	for _, row := range refusalRows() {
		which := row.want.ProtoReflect().WhichOneof(row.want.ProtoReflect().Descriptor().Oneofs().ByName("err"))
		seen[string(which.Name())] = true
	}

	cases := (&inventoryv1.InventoryServiceError{}).ProtoReflect().Descriptor().Oneofs().ByName("err").Fields()
	for i := range cases.Len() {
		name := string(cases.Get(i).Name())
		if !seen[name] {
			t.Errorf("no row for the case %s", name)
		}
	}

	if len(seen) != cases.Len() {
		t.Errorf("%d cases covered, the proto has %d", len(seen), cases.Len())
	}
}

// TestRefusalFactsAtTheOrigin holds the pure origins to the facts they set beside their sentence (#527): the case then
// carries the numbers, the status or the value typed, not only the words — and the words stay what they were.
func TestRefusalFactsAtTheOrigin(t *testing.T) {
	line := func(counted, expected int64) *inventoryv1.ReceivedCountLine {
		return &inventoryv1.ReceivedCountLine{ReceivedCount: counted, ExpectedReceivedCount: expected}
	}
	reason := func(r inventoryv1.AccountNotActiveReason) *inventoryv1.InventoryServiceError {
		name := "BCA"
		if r == inventoryv1.AccountNotActiveReason_ACCOUNT_NOT_ACTIVE_REASON_NOT_THE_TEAMS {
			name = ""
		}

		return &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_AccountNotActive{
			AccountNotActive: &inventoryv1.AccountNotActiveError{AccountId: 15, AccountName: name, Reason: r},
		}}
	}
	_, expiryErr := expiryDay("2026-02-30")

	rows := []refusalRow{
		{
			name: "count_stale",
			err:  countStale(judgeCountLine(line(7, 6), "KH-01", 5, 0, 10, "ordered")),
			msg: "the line's received count changed since the form opened: KH-01 now reads 5 received, not 6 — someone " +
				"corrected it first; reload and correct again",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountStale{
				CountStale: &inventoryv1.CountStaleError{Received: 5, Expected: 6},
			}},
		},
		{
			name: "count_no_change",
			err:  countNoChange(judgeCountLine(line(5, 5), "KH-01", 5, 0, 10, "ordered")),
			msg:  "nothing to correct: KH-01 already reads 5 received",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountNoChange{
				CountNoChange: &inventoryv1.CountNoChangeError{Received: 5},
			}},
		},
		{
			name: "count_below_broken",
			err:  countBelowBroken(judgeCountLine(line(1, 5), "KH-01", 5, 2, 10, "ordered")),
			msg:  "the real count is below the broken units: KH-01 has 2 broken in the box — the real count is at least 2",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountBelowBroken{
				CountBelowBroken: &inventoryv1.CountBelowBrokenError{Broken: 2},
			}},
		},
		{
			name: "count_over_line",
			err:  countOverLine(judgeCountLine(line(11, 5), "KH-01", 5, 0, 10, "sent")),
			msg: "the real count is above what the line says: KH-01 — 10 sent; a unit over the line is found stock: " +
				"Adjust › Found",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountOverLine{
				CountOverLine: &inventoryv1.CountOverLineError{LineCount: 10},
			}},
		},
		{
			name: "transfer_wrong_status",
			err: transferWrongStatus(requireStatus(&models.WarehouseTransfer{Status: models.TransferCreated}, "accepted",
				models.TransferShipped, models.TransferArrived)),
			msg: "the transfer is not in a status that allows this: a transfer is accepted only while [shipped arrived], " +
				"and this one is created",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferWrongStatus{
				TransferWrongStatus: &inventoryv1.TransferWrongStatusError{
					Status: inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_CREATED,
					Allowed: []inventoryv1.WarehouseTransferStatus{
						inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_SHIPPED,
						inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED,
					},
				},
			}},
		},
		{
			name: "custom_shipment_wrong_status",
			err: customShipmentWrongStatus(requireCustomShipmentStatus(
				&models.CustomShipment{Status: models.CustomShipmentPicked}, "cancelled", models.CustomShipmentRequested)),
			msg: "custom shipment is in the wrong status for this: a custom shipment is cancelled only while [requested], " +
				"and this one is picked",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentWrongStatus{
				CustomShipmentWrongStatus: &inventoryv1.CustomShipmentWrongStatusError{
					Status:  inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_PICKED,
					Allowed: []inventoryv1.CustomShipmentStatus{inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_REQUESTED},
				},
			}},
		},
		{
			name: "restock_expiry_invalid",
			err:  restockExpiryInvalid(expiryErr),
			msg:  "the expiry is not a day on the calendar: \"2026-02-30\"",
			want: &inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockExpiryInvalid{
				RestockExpiryInvalid: &inventoryv1.RestockExpiryInvalidError{Expiry: "2026-02-30"},
			}},
		},
		{
			name: "account_not_active (not the team's)",
			err:  accountNotActive(accountAnswer{id: 15}.checkActive()),
			msg:  "account #15 is not one of the team's active accounts",
			want: reason(inventoryv1.AccountNotActiveReason_ACCOUNT_NOT_ACTIVE_REASON_NOT_THE_TEAMS),
		},
		{
			name: "account_not_active (archived)",
			err:  accountNotActive(accountAnswer{id: 15, found: true, account: PayingAccount{Name: "BCA"}}.checkActive()),
			msg:  "BCA is archived — it is not one of the team's active accounts",
			want: reason(inventoryv1.AccountNotActiveReason_ACCOUNT_NOT_ACTIVE_REASON_ARCHIVED),
		},
		{
			name: "account_not_active (no bank)",
			err: accountNotActive(accountAnswer{
				id: 15, found: true, account: PayingAccount{Name: "BCA", Active: true, Unknown: true},
			}.checkActive()),
			msg:  "BCA has no bank named yet — it is not one of the team's active accounts",
			want: reason(inventoryv1.AccountNotActiveReason_ACCOUNT_NOT_ACTIVE_REASON_NO_BANK),
		},
	}

	for _, row := range rows {
		t.Run(row.name, func(t *testing.T) {
			var connectErr *connect.Error
			if !errors.As(row.err, &connectErr) {
				t.Fatalf("%v is not a Connect error", row.err)
			}

			if connectErr.Message() != row.msg {
				t.Errorf("message\n %q\nwant\n %q", connectErr.Message(), row.msg)
			}

			got := refusalIn(t, row.err)
			if !proto.Equal(got, row.want) {
				t.Errorf("case\n %v\nwant\n %v", got, row.want)
			}
		})
	}
}

// TestReturnCountReasonsAreDistinct holds every return-count sentence to its own reason on the wire.
func TestReturnCountReasonsAreDistinct(t *testing.T) {
	seen := map[inventoryv1.ReturnCountMismatchReason]bool{}

	for reason := inventory_mutations.ReturnNothingDrawn; reason <= inventory_mutations.ReturnProductsUncounted; reason++ {
		wire := returnCountReasons[reason]
		if wire == inventoryv1.ReturnCountMismatchReason_RETURN_COUNT_MISMATCH_REASON_UNSPECIFIED || seen[wire] {
			t.Errorf("reason %d reads as %v on the wire", reason, wire)
		}

		seen[wire] = true
	}

	if len(seen) != len(inventoryv1.ReturnCountMismatchReason_name)-1 {
		t.Errorf("%d reasons mapped, the proto has %d", len(seen), len(inventoryv1.ReturnCountMismatchReason_name)-1)
	}
}

// WantRefusalCase fails the test unless err carries an InventoryServiceError whose case is want (its proto name, e.g.
// "rack_not_found") — the assertion beside each refusal test's Connect code (#527). Exported for the external test
// package (refusals_test.go wantCase).
func WantRefusalCase(t *testing.T, err error, want string) {
	t.Helper()

	got := refusalCaseName(err)
	if got != want {
		t.Errorf("refusal case %s, want %s (%v)", got, want, err)
	}
}

// refusalCaseName is the case err carries — or, in angle brackets, why it carries none.
func refusalCaseName(err error) string {
	if err == nil {
		return "<nil>"
	}

	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		return "<not a Connect error>"
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*inventoryv1.InventoryServiceError)
		if !ok {
			continue
		}

		which := typed.ProtoReflect().WhichOneof(typed.ProtoReflect().Descriptor().Oneofs().ByName("err"))
		if which == nil {
			return "<no case>"
		}

		return string(which.Name())
	}

	return "<no InventoryServiceError>"
}
