package inventory_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// A REFUSAL NAMES THE PRODUCT — AND THE RACK — IT IS ABOUT (a-move-is-all-or-nothing: *"the error names the product"*;
// each-service-declares-its-refusals-as-one-error-oneof, its ⚠ *my spec* 1: a case whose sentence needs a name carries it
// beside its id, never a raw id in the sentence). The refusals below are made where only ids are at hand — a ledger's
// short line, a take's count, a parcel's goods-missing note — and a product's name is product_service's (HARD RULE 3), so
// it is read AFTER the handler refused, outside its transaction, through the ProductReader seam the take and the
// transfers already ask: ONE Facts call for every product the refusal names, as the request's team. A rack's code is ONE
// by-id read of placements, in the request's team (the warehouse) only — a rack id another warehouse owns stays unnamed.
//
// The typed case was encoded when the refusal was made (connect encodes a detail when it is added), so the refusal is
// made again with the names in — its code, its message and every other field as they were, as CountRefusalNames does for
// a count's starter (count_lock_names.go). A read that fails, or a product or rack it does not find, leaves that name
// empty: the person still reads the sentence, saying *the product* / *the rack* — a refusal never turns into an Internal.
// Nothing runs on a call that succeeded.
//
// One door: every inventory RPC over HTTP passes RefusalNames (mounted in register.go beside CountRefusalNames). The
// in-process seams pass no interceptor — the order's take (OrderTransactionCreate), its cancel's check (StockLockCheck)
// and the return accept (OrderTransactionReturn, cmd/app_development/stock_picker.go). Of the cases named here only the
// return's return_count_mismatch reaches one of them, and it reaches selling unnamed.

// RefusalNames is the unary interceptor that fills the product names and rack codes a refused RPC's
// InventoryServiceError names by id. Every other error, and every answer, passes untouched.
func (s *Service) RefusalNames() connect.Interceptor {
	return connect.UnaryInterceptorFunc(func(next connect.UnaryFunc) connect.UnaryFunc {
		return func(ctx context.Context, req connect.AnyRequest) (connect.AnyResponse, error) {
			res, err := next(ctx, req)
			if err != nil {
				err = s.nameRefusal(ctx, requestTeam(req), err)
			}

			return res, err
		}
	})
}

// requestTeam is the team a request is scoped to, as its handler reads it: its team_id — or, for a request that names
// only its warehouse (StockAdjust), the warehouse_id. 0 when it carries neither.
func requestTeam(req connect.AnyRequest) uint64 {
	msg := req.Any()

	scoped, ok := msg.(interface{ GetTeamId() uint64 })
	if ok && scoped.GetTeamId() != 0 {
		return scoped.GetTeamId()
	}

	warehouse, ok := msg.(interface{ GetWarehouseId() uint64 })
	if ok {
		return warehouse.GetWarehouseId()
	}

	return 0
}

// nameSlot is one place a refusal names a product or a rack by id: the id, and the name to fill.
type nameSlot struct {
	id   uint64
	name *string
}

// refusalNameSlots is every product and every rack `typed` names by id only, each with the field its name goes in —
// none when its case names neither. The `*_not_owned` cases are not here: another team's product name is not the
// caller's to read. Nor is order_transaction_refused: the order screens name its lines themselves (takeRefusal.ts).
func refusalNameSlots(typed *inventoryv1.InventoryServiceError) (products, racks []nameSlot) {
	switch e := typed.GetErr().(type) {
	case *inventoryv1.InventoryServiceError_NotOnTheRack:
		products = append(products, nameSlot{e.NotOnTheRack.GetProductId(), &e.NotOnTheRack.ProductName})
	case *inventoryv1.InventoryServiceError_RackShort:
		products = append(products, nameSlot{e.RackShort.GetProductId(), &e.RackShort.ProductName})
	case *inventoryv1.InventoryServiceError_NeverStockedHere:
		products = append(products, nameSlot{e.NeverStockedHere.GetProductId(), &e.NeverStockedHere.ProductName})
	case *inventoryv1.InventoryServiceError_NotEnoughStock:
		products = append(products, nameSlot{e.NotEnoughStock.GetProductId(), &e.NotEnoughStock.ProductName})
	case *inventoryv1.InventoryServiceError_CountTakesMoreThanHeld:
		c := e.CountTakesMoreThanHeld
		products = append(products, nameSlot{c.GetProductId(), &c.ProductName})
	case *inventoryv1.InventoryServiceError_ReturnCountMismatch:
		c := e.ReturnCountMismatch
		products = append(products, nameSlot{c.GetProductId(), &c.ProductName})
	case *inventoryv1.InventoryServiceError_OrderFoundNotTaken:
		c := e.OrderFoundNotTaken
		products = append(products, nameSlot{c.GetProductId(), &c.ProductName})
	case *inventoryv1.InventoryServiceError_OrderFoundMoreThanTaken:
		c := e.OrderFoundMoreThanTaken
		products = append(products, nameSlot{c.GetProductId(), &c.ProductName})
	case *inventoryv1.InventoryServiceError_TransferShort:
		products = shortLineSlots(e.TransferShort.GetLines())
	case *inventoryv1.InventoryServiceError_CustomShipmentShort:
		products = shortLineSlots(e.CustomShipmentShort.GetLines())
	case *inventoryv1.InventoryServiceError_ReshipShort:
		for _, line := range e.ReshipShort.GetLines() {
			products = append(products, nameSlot{line.GetProductId(), &line.ProductName})
		}
	case *inventoryv1.InventoryServiceError_MissingLineTwice:
		racks = append(racks, nameSlot{e.MissingLineTwice.GetRackId(), &e.MissingLineTwice.RackCode})
	case *inventoryv1.InventoryServiceError_MissingRack:
		racks = append(racks, nameSlot{e.MissingRack.GetRackId(), &e.MissingRack.RackCode})
	case *inventoryv1.InventoryServiceError_MissingTooMany:
		c := e.MissingTooMany
		products = append(products, nameSlot{c.GetProductId(), &c.ProductName})
		racks = append(racks, nameSlot{c.GetRackId(), &c.RackCode})
	}

	return products, racks
}

// shortLineSlots is each short line's product — a transfer's or a sample's.
func shortLineSlots(lines []*inventoryv1.ShortLine) []nameSlot {
	slots := make([]nameSlot, 0, len(lines))
	for _, line := range lines {
		slots = append(slots, nameSlot{line.GetProductId(), &line.ProductName})
	}

	return slots
}

// nameRefusal is `err` with the products and racks its InventoryServiceError names by id filled in, made again — or
// `err` itself when it carries no such case, or no name could be read.
func (s *Service) nameRefusal(ctx context.Context, teamID uint64, err error) error {
	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		return err
	}

	details := connectErr.Details()

	for at, detail := range details {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*inventoryv1.InventoryServiceError)
		if !ok {
			continue
		}

		products, racks := refusalNameSlots(typed)
		namedProducts := s.nameProducts(ctx, teamID, products)
		namedRacks := s.nameRacks(ctx, teamID, racks)

		if !namedProducts && !namedRacks {
			return err
		}

		return remadeRefusal(connectErr, details, at, typed)
	}

	return err
}

// remadeRefusal is the refusal made again through san_refusal.New with its InventoryServiceError (details[at])
// re-encoded: the same code, the same sentence underneath (so errors.Is still answers), every other detail after it and
// its metadata as they were. A case that cannot be encoded leaves the refusal as it was — New would drop it.
func remadeRefusal(
	connectErr *connect.Error,
	details []*connect.ErrorDetail,
	at int,
	typed *inventoryv1.InventoryServiceError,
) error {
	_, err := connect.NewErrorDetail(typed)
	if err != nil {
		return connectErr
	}

	out := san_refusal.New(connectErr.Code(), connectErr.Unwrap(), typed)

	for i, detail := range details {
		if i == at {
			continue
		}

		out.AddDetail(detail)
	}

	for key, values := range connectErr.Meta() {
		out.Meta()[key] = values
	}

	return out
}

// unnamedIDs is the ids of the slots still unnamed, each once.
func unnamedIDs(slots []nameSlot) []uint64 {
	ids := make([]uint64, 0, len(slots))
	seen := make(map[uint64]bool, len(slots))

	for _, slot := range slots {
		if slot.id == 0 || *slot.name != "" || seen[slot.id] {
			continue
		}

		seen[slot.id] = true
		ids = append(ids, slot.id)
	}

	return ids
}

// nameProducts fills each slot's product name in ONE Facts call, as the request's team. Whether any name was filled — a
// failed read fills none.
func (s *Service) nameProducts(ctx context.Context, teamID uint64, slots []nameSlot) bool {
	ids := unnamedIDs(slots)
	if len(ids) == 0 {
		return false
	}

	facts, err := s.products.Facts(ctx, teamID, ids)
	if err != nil {
		return false
	}

	named := false

	for _, slot := range slots {
		name := facts[slot.id].Name
		if *slot.name != "" || name == "" {
			continue
		}

		*slot.name = name
		named = true
	}

	return named
}

// nameRacks fills each slot's rack code in ONE by-id read of the warehouse's racks (deleted ones too — the code is still
// the rack's). Whether any code was filled — a failed read fills none.
func (s *Service) nameRacks(ctx context.Context, warehouseID uint64, slots []nameSlot) bool {
	ids := unnamedIDs(slots)
	if len(ids) == 0 {
		return false
	}

	var racks []models.Rack

	err := s.db.
		WithContext(ctx).
		Select("id", "code").
		Where("id IN ? AND warehouse_id = ?", ids, warehouseID).
		Find(&racks).
		Error
	if err != nil {
		return false
	}

	codes := make(map[uint64]string, len(racks))
	for _, rack := range racks {
		codes[rack.ID] = rack.Code
	}

	named := false

	for _, slot := range slots {
		code := codes[slot.id]
		if *slot.name != "" || code == "" {
			continue
		}

		*slot.name = code
		named = true
	}

	return named
}
