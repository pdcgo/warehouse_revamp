package stock_v1

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RackMove — goods go from one rack to another of the same warehouse (rack_flow.md, *Pindah rak*):
//
//   - both racks must be this warehouse's;
//   - each SKU is taken from the source rack's OLDEST slots first (created_at, then id), good and broken apart;
//   - every slot taken from gives a NEW slot on the destination that copies all of it but the rack and the count, so
//     the FIFO order and the unit costs stand;
//   - all or nothing: one SKU short refuses the whole move;
//   - no statement changes — the units stay in the warehouse — but each SKU's statement row is LOCKED, in sku_id order
//     (kunci sku_statement): two moves of one SKU queue, and so will an order's take.
func (s *Service) RackMove(
	ctx context.Context,
	req *connect.Request[stockv1.RackMoveRequest],
) (*connect.Response[stockv1.RackMoveResponse], error) {
	msg := req.Msg
	move := m.SlotMove{
		WarehouseID: msg.GetWarehouseId(),
		FromRackID:  msg.GetFromRackId(),
		ToRackID:    msg.GetToRackId(),
		CreatedBy:   actorFrom(ctx),
	}

	// A SKU named twice is one ask: checked apart, each line could pass while the two together are short.
	good, broken := map[uint64]int64{}, map[uint64]int64{}
	skus := make([]uint64, 0, len(msg.GetItems()))

	for _, it := range msg.GetItems() {
		good[it.GetSkuId()] += it.GetGood()
		broken[it.GetSkuId()] += it.GetBroken()
		skus = append(skus, it.GetSkuId())
	}

	slices.Sort(skus)
	skus = slices.Compact(skus)

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		err := racksOfWarehouse(tx, move.WarehouseID, map[uint64]bool{move.FromRackID: true, move.ToRackID: true})
		if err != nil {
			return err
		}

		err = lockStatements(tx, move.WarehouseID, skus)
		if err != nil {
			return err
		}

		err = tx.Create(&move).Error
		if err != nil {
			return dbError(err)
		}

		err = moveSlots(tx, move, m.SlotKindGood, skus, good)
		if err != nil {
			return err
		}

		return moveSlots(tx, move, m.SlotKindBroken, skus, broken)
	})

	var short shortRack
	if errors.As(err, &short) {
		return nil, s.refuseShort(ctx, short)
	}

	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&stockv1.RackMoveResponse{MoveId: move.ID}), nil
}

// shortRack is why a move is refused: the source rack holds fewer units of this SKU than asked.
type shortRack struct {
	skuID uint64
	kind  string
	left  int64
}

func (e shortRack) Error() string {
	return fmt.Sprintf("product %d: only %d %s units left on this rack", e.skuID, e.left, e.kind)
}

// refuseShort names the product for the person reading the refusal — asked after the transaction is over, so no lock
// waits on another service. A product it cannot name is refused by its id.
func (s *Service) refuseShort(ctx context.Context, short shortRack) error {
	reason := error(short)

	found, _, err := s.products.SearchAmong(ctx, []uint64{short.skuID}, "", 0, 1)
	if err == nil && len(found) == 1 {
		reason = fmt.Errorf("%s: only %d %s units left on this rack", found[0].Name, short.left, short.kind)
	}

	return connect.NewError(connect.CodeFailedPrecondition, reason)
}

// moveSlotsSQL moves every SKU asked for in one statement; the verbs are the slot table (%[1]s) and the columns only a
// broken slot has (%[2]s). `before` is how many units lie in older slots, so a slot gives LEAST(its count, what is still
// wanted). nextval runs over the sorted rows: new slots copied from slots of one second keep their order by id too.
const moveSlotsSQL = `
	WITH want AS (
		SELECT * FROM unnest(CAST(? AS bigint[]), CAST(? AS bigint[])) AS w (sku, units)
	), held AS (
		SELECT s.id, s.count, w.sku, w.units,
		       SUM(s.count) OVER (PARTITION BY s.sku_id ORDER BY s.created_at, s.id) - s.count AS before
		FROM %[1]s s JOIN want w ON w.sku = s.sku_id
		WHERE s.rack_id = ? AND s.count > 0
	), take AS MATERIALIZED (
		SELECT h.id AS from_id, nextval(pg_get_serial_sequence('%[1]s', 'id')) AS to_id, h.sku,
		       LEAST(h.count, h.units - h.before)::bigint AS moved
		FROM (SELECT * FROM held WHERE before < units ORDER BY sku, before) h
	), emptied AS (
		UPDATE %[1]s s SET count = s.count - t.moved FROM take t WHERE s.id = t.from_id
	), filled AS (
		INSERT INTO %[1]s (id, rack_id, count, sku_id, supplier_id, tx_id, tx_item_id, warehouse_id, team_id,
		                   unit_price, unit_shipping_cost, unit_additional_shipping_cost, created_at%[2]s)
		SELECT t.to_id, ?, t.moved, sku_id, supplier_id, tx_id, tx_item_id, warehouse_id, team_id,
		       unit_price, unit_shipping_cost, unit_additional_shipping_cost, created_at%[2]s
		FROM take t JOIN %[1]s s ON s.id = t.from_id
	), recorded AS (
		INSERT INTO stock_slot_move_items (move_id, sku_id, kind, from_slot_id, to_slot_id, count)
		SELECT ?, t.sku, ?, t.from_id, t.to_id, t.moved FROM take t ORDER BY t.to_id
	)
	SELECT sku, SUM(moved)::bigint AS moved FROM take GROUP BY sku`

// moveSlots moves one kind's units, or refuses with a shortRack — the caller's rollback then undoes what was moved.
func moveSlots(tx *gorm.DB, move m.SlotMove, kind string, skus []uint64, want map[uint64]int64) error {
	ids, units := []string{}, []string{}

	for _, sku := range skus {
		if want[sku] > 0 {
			ids = append(ids, strconv.FormatUint(sku, 10))
			units = append(units, strconv.FormatInt(want[sku], 10))
		}
	}

	if len(ids) == 0 {
		return nil
	}

	sql := fmt.Sprintf(moveSlotsSQL, "stock_sku_slots", "")
	if kind == m.SlotKindBroken {
		sql = fmt.Sprintf(moveSlotsSQL, "stock_sku_broken_slots", ", notes, image_of_proof_url, adjustment_id")
	}

	rows := []struct {
		Sku   uint64
		Moved int64
	}{}

	err := tx.Raw(sql,
		"{"+strings.Join(ids, ",")+"}", "{"+strings.Join(units, ",")+"}", move.FromRackID, move.ToRackID, move.ID, kind,
	).Scan(&rows).Error
	if err != nil {
		return dbError(err)
	}

	moved := map[uint64]int64{}
	for _, r := range rows {
		moved[r.Sku] = r.Moved
	}

	for _, sku := range skus {
		if moved[sku] < want[sku] {
			return shortRack{skuID: sku, kind: kind, left: moved[sku]}
		}
	}

	return nil
}
