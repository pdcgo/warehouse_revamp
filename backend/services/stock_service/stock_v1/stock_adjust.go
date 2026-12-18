package stock_v1

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

var adjustmentTypes = map[stockv1.AdjustmentType]string{
	stockv1.AdjustmentType_ADJUSTMENT_TYPE_BROKEN: m.AdjustmentBroken,
	stockv1.AdjustmentType_ADJUSTMENT_TYPE_LOST:   m.AdjustmentLost,
	stockv1.AdjustmentType_ADJUSTMENT_TYPE_FOUND:  m.AdjustmentFound,
}

// StockAdjust — goods on a rack turned out broken, lost, or found again (adjustment_flow.md):
//
//   - broken and lost units leave the rack's OLDEST good slots first; each slot taken from gives one new broken or lost
//     slot with its costs and origin;
//   - found units close the SKU's oldest losses in the warehouse, each giving a new good slot on this rack with the
//     loss's costs and the date the goods had before they went missing; units no loss covers take the costs of the SKU's
//     newest good slot there, dated now;
//   - all or nothing: one SKU that cannot be taken in full refuses the whole record;
//   - each SKU's statement is LOCKED first, in sku_id order (kunci sku_statement), as every step lowering a slot does.
//
// Its refusals are in Indonesian, for the person at the shelf (penyesuaian-dibaca-ulang-sebelum-dicatat). A SKU is named
// once — the contract's rule.
func (s *Service) StockAdjust(
	ctx context.Context,
	req *connect.Request[stockv1.StockAdjustRequest],
) (*connect.Response[stockv1.StockAdjustResponse], error) {
	msg := req.Msg
	adj := m.Adjustment{
		WarehouseID: msg.GetWarehouseId(),
		Type:        adjustmentTypes[msg.GetType()],
		RackID:      msg.GetRackId(),
		CreatedBy:   actorFrom(ctx),
	}

	want := make([]adjustWant, 0, len(msg.GetItems()))
	skus := make([]uint64, 0, len(msg.GetItems()))
	racks := map[uint64]bool{adj.RackID: true}

	for _, it := range msg.GetItems() {
		want = append(want, adjustWant{
			Sku: it.GetSkuId(), Units: it.GetCount(),
			Notes: blankToNil(it.Notes), Photo: blankToNil(it.ImageOfProofUrl),
		})
		skus = append(skus, it.GetSkuId())
	}

	slices.Sort(skus)

	if adj.Type == m.AdjustmentBroken {
		racks[msg.GetBrokenRackId()] = true
	}

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		err := racksOfWarehouse(tx, adj.WarehouseID, racks)
		if connect.CodeOf(err) == connect.CodeInvalidArgument {
			return invalid("rak tidak ditemukan atau milik gudang lain")
		}

		if err != nil {
			return err
		}

		err = lockStatements(tx, adj.WarehouseID, skus)
		if err != nil {
			return err
		}

		err = tx.Create(&adj).Error
		if err != nil {
			return dbError(err)
		}

		done, err := adjustSlots(tx, adj, msg.GetBrokenRackId(), want)
		if err != nil {
			return err
		}

		deltas := make(map[uint64]statementDelta, len(want))

		for _, w := range want {
			d := done[w.Sku]

			if d.Units < w.Units {
				return refusedSku{skuID: w.Sku, reason: refusalOf(adj.Type, d.Units)}
			}

			switch adj.Type {
			case m.AdjustmentBroken:
				deltas[w.Sku] = statementDelta{ready: -w.Units, broken: w.Units}
			case m.AdjustmentLost:
				deltas[w.Sku] = statementDelta{ready: -w.Units, lost: w.Units}
			case m.AdjustmentFound:
				deltas[w.Sku] = statementDelta{ready: w.Units, lost: -d.Matched}
			}
		}

		return bumpStatements(tx, adj.WarehouseID, deltas)
	})

	var refused refusedSku
	if errors.As(err, &refused) {
		return nil, s.refuseSku(ctx, refused)
	}

	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&stockv1.StockAdjustResponse{AdjustmentId: adj.ID}), nil
}

// refusedSku is why a whole record is refused: this SKU could not be taken in full.
type refusedSku struct {
	skuID  uint64
	reason string
}

func (e refusedSku) Error() string {
	return fmt.Sprintf("produk %d: %s", e.skuID, e.reason)
}

func refusalOf(kind string, units int64) string {
	if kind == m.AdjustmentFound {
		return "belum pernah ada stoknya di gudang ini, jadi harganya tidak diketahui"
	}

	return fmt.Sprintf("barang baik di rak ini tinggal %d", units)
}

// refuseSku names the product, after the transaction is over: no lock waits on another service.
func (s *Service) refuseSku(ctx context.Context, refused refusedSku) error {
	reason := error(refused)

	found, _, err := s.products.SearchAmong(ctx, []uint64{refused.skuID}, "", 0, 1)
	if err == nil && len(found) == 1 {
		reason = fmt.Errorf("%s: %s", found[0].Name, refused.reason)
	}

	return connect.NewError(connect.CodeFailedPrecondition, reason)
}

type adjustWant struct {
	Sku   uint64  `json:"sku"`
	Units int64   `json:"units"`
	Notes *string `json:"notes"`
	Photo *string `json:"photo"`
}

// adjustDone is how many units of a SKU were taken in — and, for found goods, how many of them closed a recorded loss.
type adjustDone struct {
	Sku     uint64
	Units   int64
	Matched int64
}

// takeGoodSQL turns good units on a rack into broken or lost ones, every SKU in one statement; the verbs are the new
// slots' table (%[1]s), the columns only that table has (%[2]s) and their values (%[3]s). `before` is how many units lie
// in older slots, so a slot gives LEAST(its count, what is still wanted).
const takeGoodSQL = `
	WITH want AS (
		SELECT * FROM jsonb_to_recordset(CAST(? AS jsonb)) AS w (sku bigint, units bigint, notes text, photo text)
	), held AS (
		SELECT s.id, s.count, w.*,
		       SUM(s.count) OVER (PARTITION BY s.sku_id ORDER BY s.created_at, s.id) - s.count AS before
		FROM stock_sku_slots s JOIN want w ON w.sku = s.sku_id
		WHERE s.rack_id = ? AND s.count > 0
	), take AS MATERIALIZED (
		SELECT h.id AS from_id, nextval(pg_get_serial_sequence('%[1]s', 'id')) AS to_id, h.sku, h.notes, h.photo,
		       LEAST(h.count, h.units - h.before)::bigint AS moved
		FROM (SELECT * FROM held WHERE before < units ORDER BY sku, before) h
	), emptied AS (
		UPDATE stock_sku_slots s SET count = s.count - t.moved FROM take t WHERE s.id = t.from_id
	), filled AS (
		INSERT INTO %[1]s (id, adjustment_id, count, sku_id, supplier_id, tx_id, tx_item_id, warehouse_id, team_id,
		                   unit_price, unit_shipping_cost, unit_additional_shipping_cost%[2]s)
		SELECT t.to_id, ?, t.moved, s.sku_id, s.supplier_id, s.tx_id, s.tx_item_id, s.warehouse_id, s.team_id,
		       s.unit_price, s.unit_shipping_cost, s.unit_additional_shipping_cost%[3]s
		FROM take t JOIN stock_sku_slots s ON s.id = t.from_id
	), recorded AS (
		INSERT INTO stock_adjustment_items (adjustment_id, sku_id, from_slot_id, to_slot_id, count)
		SELECT ?, t.sku, t.from_id, t.to_id, t.moved FROM take t ORDER BY t.to_id
	)
	SELECT sku, SUM(moved)::bigint AS units, 0 AS matched FROM take GROUP BY sku`

// takeFoundSQL puts found units on a rack. `matched` closes the SKU's oldest losses; `topped` is the rest, priced by its
// newest good slot — absent when the SKU never had one here, which leaves it short. A loss recorded in the warehouse
// names the slot it came from, and the new slot takes that slot's date: the FIFO order is as it was.
const takeFoundSQL = `
	WITH want AS (
		SELECT * FROM jsonb_to_recordset(CAST(@want AS jsonb)) AS w (sku bigint, units bigint)
	), held AS (
		SELECT l.id, l.count, w.sku, w.units,
		       SUM(l.count) OVER (PARTITION BY l.sku_id ORDER BY l.created_at, l.id) - l.count AS before
		FROM stock_sku_lost_slots l JOIN want w ON w.sku = l.sku_id
		WHERE l.warehouse_id = @warehouse AND l.count > 0
	), matched AS MATERIALIZED (
		SELECT h.id AS from_id, nextval(pg_get_serial_sequence('stock_sku_slots', 'id')) AS to_id, h.sku,
		       LEAST(h.count, h.units - h.before)::bigint AS moved
		FROM (SELECT * FROM held WHERE before < units ORDER BY sku, before) h
	), closed AS (
		SELECT sku, SUM(moved)::bigint AS units FROM matched GROUP BY sku
	), topped AS MATERIALIZED (
		SELECT n.id AS like_id, nextval(pg_get_serial_sequence('stock_sku_slots', 'id')) AS to_id, w.sku,
		       w.units - COALESCE(c.units, 0) AS moved
		FROM want w LEFT JOIN closed c ON c.sku = w.sku
		CROSS JOIN LATERAL (
			SELECT s.id FROM stock_sku_slots s WHERE s.warehouse_id = @warehouse AND s.sku_id = w.sku
			ORDER BY s.created_at DESC, s.id DESC LIMIT 1
		) n
		WHERE w.units > COALESCE(c.units, 0)
	), emptied AS (
		UPDATE stock_sku_lost_slots l SET count = l.count - t.moved FROM matched t WHERE l.id = t.from_id
	), filled AS (
		INSERT INTO stock_sku_slots (id, rack_id, count, sku_id, supplier_id, tx_id, tx_item_id, warehouse_id, team_id,
		                             unit_price, unit_shipping_cost, unit_additional_shipping_cost, created_at)
		SELECT t.to_id, CAST(@rack AS bigint), t.moved, l.sku_id, l.supplier_id, l.tx_id, l.tx_item_id, l.warehouse_id, l.team_id,
		       l.unit_price, l.unit_shipping_cost, l.unit_additional_shipping_cost, COALESCE(o.created_at, l.created_at)
		FROM matched t JOIN stock_sku_lost_slots l ON l.id = t.from_id
		LEFT JOIN stock_adjustment_items i ON i.adjustment_id = l.adjustment_id AND i.to_slot_id = l.id
		LEFT JOIN stock_sku_slots o ON o.id = i.from_slot_id
		UNION ALL
		SELECT t.to_id, CAST(@rack AS bigint), t.moved, s.sku_id, s.supplier_id, s.tx_id, s.tx_item_id, s.warehouse_id, s.team_id,
		       s.unit_price, s.unit_shipping_cost, s.unit_additional_shipping_cost, NOW()
		FROM topped t JOIN stock_sku_slots s ON s.id = t.like_id
	), recorded AS (
		INSERT INTO stock_adjustment_items (adjustment_id, sku_id, from_slot_id, to_slot_id, count)
		SELECT CAST(@adjustment AS bigint), sku, from_id, to_id, moved FROM matched
		UNION ALL
		SELECT CAST(@adjustment AS bigint), sku, NULL, to_id, moved FROM topped
	)
	SELECT w.sku, COALESCE(c.units, 0) + COALESCE(t.moved, 0) AS units, COALESCE(c.units, 0) AS matched
	FROM want w LEFT JOIN closed c ON c.sku = w.sku LEFT JOIN topped t ON t.sku = w.sku`

// adjustSlots moves the units between the slot tables and answers what each SKU gave. A short SKU is the caller's to
// refuse; its rollback undoes the rest.
func adjustSlots(tx *gorm.DB, adj m.Adjustment, brokenRackID uint64, want []adjustWant) (map[uint64]adjustDone, error) {
	body, err := json.Marshal(want)
	if err != nil {
		return nil, dbError(err)
	}

	var q *gorm.DB

	switch adj.Type {
	case m.AdjustmentBroken:
		q = tx.Raw(
			fmt.Sprintf(takeGoodSQL, "stock_sku_broken_slots", ", rack_id, notes, image_of_proof_url", ", CAST(? AS bigint), t.notes, t.photo"),
			string(body), adj.RackID, adj.ID, brokenRackID, adj.ID)
	case m.AdjustmentLost:
		q = tx.Raw(fmt.Sprintf(takeGoodSQL, "stock_sku_lost_slots", ", notes", ", t.notes"), string(body), adj.RackID, adj.ID, adj.ID)
	case m.AdjustmentFound:
		q = tx.Raw(takeFoundSQL, map[string]any{
			"want": string(body), "warehouse": adj.WarehouseID, "rack": adj.RackID, "adjustment": adj.ID,
		})
	default:
		return nil, invalid("jenis penyesuaian tidak dikenal")
	}

	rows := []adjustDone{}

	err = q.Scan(&rows).Error
	if err != nil {
		return nil, dbError(err)
	}

	done := make(map[uint64]adjustDone, len(rows))
	for _, r := range rows {
		done[r.Sku] = r
	}

	return done, nil
}
