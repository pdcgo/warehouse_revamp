package inventory_v1

import (
	"fmt"
	"testing"

	"google.golang.org/protobuf/proto"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// EVERY CASE NAMING A PRODUCT OR A RACK BY ID HAS ITS SLOT (#527 phase E, refusal_names.go) — a pure unit test, no
// database. Each row's case goes through refusalNameSlots, every product slot is filled `P<id>` and every rack slot
// `R<id>`, and the case must then equal the row's `want` (proto.Equal): a slot reading the wrong id, or writing into
// the wrong field, fails its row. A case naming no one — a `*_not_owned` case (another team's product is not the
// caller's to read), the take's order_transaction_refused (the order screens name its lines) — has no slot.

func TestRefusalNameSlots(t *testing.T) {
	rows := []struct {
		what string
		err  *inventoryv1.InventoryServiceError
		want *inventoryv1.InventoryServiceError
	}{
		{"not_on_the_rack",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NotOnTheRack{
				NotOnTheRack: &inventoryv1.NotOnTheRackError{ProductId: 1}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NotOnTheRack{
				NotOnTheRack: &inventoryv1.NotOnTheRackError{ProductId: 1, ProductName: "P1"}}}},
		{"rack_short",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RackShort{
				RackShort: &inventoryv1.RackShortError{ProductId: 2, Wanted: 3, Available: 1}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RackShort{
				RackShort: &inventoryv1.RackShortError{ProductId: 2, Wanted: 3, Available: 1, ProductName: "P2"}}}},
		{"never_stocked_here",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NeverStockedHere{
				NeverStockedHere: &inventoryv1.NeverStockedHereError{ProductId: 3}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NeverStockedHere{
				NeverStockedHere: &inventoryv1.NeverStockedHereError{ProductId: 3, ProductName: "P3"}}}},
		{"not_enough_stock",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NotEnoughStock{
				NotEnoughStock: &inventoryv1.NotEnoughStockError{ProductId: 4, Wanted: 9}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_NotEnoughStock{
				NotEnoughStock: &inventoryv1.NotEnoughStockError{ProductId: 4, Wanted: 9, ProductName: "P4"}}}},
		{"count_takes_more_than_held",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountTakesMoreThanHeld{
				CountTakesMoreThanHeld: &inventoryv1.CountTakesMoreThanHeldError{ProductId: 5}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CountTakesMoreThanHeld{
				CountTakesMoreThanHeld: &inventoryv1.CountTakesMoreThanHeldError{ProductId: 5, ProductName: "P5"}}}},
		{"return_count_mismatch",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReturnCountMismatch{
				ReturnCountMismatch: &inventoryv1.ReturnCountMismatchError{ProductId: 6, Drew: 3}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReturnCountMismatch{
				ReturnCountMismatch: &inventoryv1.ReturnCountMismatchError{ProductId: 6, Drew: 3, ProductName: "P6"}}}},
		{"return_count_mismatch naming no product",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReturnCountMismatch{
				ReturnCountMismatch: &inventoryv1.ReturnCountMismatchError{Counted: 1, Taken: 2}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReturnCountMismatch{
				ReturnCountMismatch: &inventoryv1.ReturnCountMismatchError{Counted: 1, Taken: 2}}}},
		{"order_found_not_taken",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderFoundNotTaken{
				OrderFoundNotTaken: &inventoryv1.OrderFoundNotTakenError{ProductId: 7, OrderId: 70}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderFoundNotTaken{
				OrderFoundNotTaken: &inventoryv1.OrderFoundNotTakenError{ProductId: 7, OrderId: 70, ProductName: "P7"}}}},
		{"order_found_more_than_taken",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderFoundMoreThanTaken{
				OrderFoundMoreThanTaken: &inventoryv1.OrderFoundMoreThanTakenError{ProductId: 8, OrderId: 80}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderFoundMoreThanTaken{
				OrderFoundMoreThanTaken: &inventoryv1.OrderFoundMoreThanTakenError{ProductId: 8, OrderId: 80, ProductName: "P8"}}}},
		{"transfer_short",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferShort{
				TransferShort: &inventoryv1.TransferShortError{Lines: []*inventoryv1.ShortLine{{ProductId: 9}, {ProductId: 10}}}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_TransferShort{
				TransferShort: &inventoryv1.TransferShortError{Lines: []*inventoryv1.ShortLine{
					{ProductId: 9, ProductName: "P9"}, {ProductId: 10, ProductName: "P10"}}}}}},
		{"custom_shipment_short",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentShort{
				CustomShipmentShort: &inventoryv1.CustomShipmentShortError{Lines: []*inventoryv1.ShortLine{{ProductId: 11}, {ProductId: 12}}}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_CustomShipmentShort{
				CustomShipmentShort: &inventoryv1.CustomShipmentShortError{Lines: []*inventoryv1.ShortLine{
					{ProductId: 11, ProductName: "P11"}, {ProductId: 12, ProductName: "P12"}}}}}},
		{"reship_short",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReshipShort{
				ReshipShort: &inventoryv1.ReshipShortError{Lines: []*inventoryv1.ReshipShortLine{
					{RestockItemId: 130, ProductId: 13}, {RestockItemId: 140, ProductId: 14}}}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_ReshipShort{
				ReshipShort: &inventoryv1.ReshipShortError{Lines: []*inventoryv1.ReshipShortLine{
					{RestockItemId: 130, ProductId: 13, ProductName: "P13"}, {RestockItemId: 140, ProductId: 14, ProductName: "P14"}}}}}},
		{"missing_line_twice",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingLineTwice{
				MissingLineTwice: &inventoryv1.MissingLineTwiceError{LineId: 150, RackId: 15}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingLineTwice{
				MissingLineTwice: &inventoryv1.MissingLineTwiceError{LineId: 150, RackId: 15, RackCode: "R15"}}}},
		{"missing_rack",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingRack{
				MissingRack: &inventoryv1.MissingRackError{LineId: 160, RackId: 16}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingRack{
				MissingRack: &inventoryv1.MissingRackError{LineId: 160, RackId: 16, RackCode: "R16"}}}},
		{"missing_rack naming no rack",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingRack{
				MissingRack: &inventoryv1.MissingRackError{LineId: 160}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingRack{
				MissingRack: &inventoryv1.MissingRackError{LineId: 160}}}},
		{"missing_too_many",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingTooMany{
				MissingTooMany: &inventoryv1.MissingTooManyError{LineId: 170, ProductId: 17, RackId: 18, Missing: 2, There: 1}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_MissingTooMany{
				MissingTooMany: &inventoryv1.MissingTooManyError{
					LineId: 170, ProductId: 17, RackId: 18, Missing: 2, There: 1, ProductName: "P17", RackCode: "R18",
				}}}},
		{"restock_product_not_owned — another team's product",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockProductNotOwned{
				RestockProductNotOwned: &inventoryv1.RestockProductNotOwnedError{ProductId: 19}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RestockProductNotOwned{
				RestockProductNotOwned: &inventoryv1.RestockProductNotOwnedError{ProductId: 19}}}},
		{"order_transaction_refused — the order screens name its lines",
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderTransactionRefused{
				OrderTransactionRefused: &inventoryv1.OrderTransactionRefusedError{
					Lines: []*inventoryv1.OrderTransactionRefusedLine{{ProductId: 20}}}}},
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_OrderTransactionRefused{
				OrderTransactionRefused: &inventoryv1.OrderTransactionRefusedError{
					Lines: []*inventoryv1.OrderTransactionRefusedLine{{ProductId: 20}}}}}},
	}

	for _, row := range rows {
		products, racks := refusalNameSlots(row.err)

		for _, slot := range products {
			if slot.id != 0 {
				*slot.name = fmt.Sprintf("P%d", slot.id)
			}
		}

		for _, slot := range racks {
			if slot.id != 0 {
				*slot.name = fmt.Sprintf("R%d", slot.id)
			}
		}

		if !proto.Equal(row.err, row.want) {
			t.Errorf("%s: named %v, want %v", row.what, row.err, row.want)
		}
	}
}
