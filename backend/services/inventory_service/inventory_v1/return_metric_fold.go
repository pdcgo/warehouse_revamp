package inventory_v1

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"gorm.io/gorm"
)

// RETURN STOCK'S WRITES (docs/business/analytic/rpc_provide_decision.md — return-stock-is-the-owners-fourteen-fields):
// `inventory_return_reports` (00073), one row per return (its take), Jakarta day, warehouse and product. Four writers,
// each folding ITS facts once:
//
//	the accept      OrderTransactionReturn, in its stock transaction — accepted, missing, broken and the accepted mark,
//	                the accept day, under the accepting warehouse (foldReturnAccept)
//	the mark        OrderStatusChanged into `return` — created and the created mark, the mark day, under the return
//	                warehouse; then whatever arrived before it (a lost end's cancel, an accept's COD) and the order's
//	                shop and creator onto the accept's rows
//	the lost end    OrderStatusChanged `return → lost` — cancel and the cancelled mark, its day, the return warehouse
//	the accept end  OrderReturnAccepted — the courier's ask, spread over the accept's products by their units
//
// ⚠ ORDER AND RACES. Events arrive in any order and may be redelivered (ordering-is-each-services-job): each listener
// first writes its own columns of the order's `inventory_ongoing_returns` row in one statement that refuses a
// redelivery (ongoing_return_listener.go) — so a fact is folded once — and then folds only what that row now makes
// known. Everything that needs the take's units waits for the mark (the only event naming the take), and the mark folds
// what came before it. Every writer of one return's rows holds THE TAKE'S ROW LOCK (inventory_transactions, FOR UPDATE)
// while it writes them — the accept already holds it — so a mark landing beside an accept either sees the accept's rows
// (and names its shop and creator on them) or is seen by it. The listeners lock the order's row, then the take; the
// accept locks only the take and reads the order's row without a lock: no cycle.

// ongoingReturnRow is the order's row as a listener's write left it (RETURNING).
type ongoingReturnRow struct {
	OrderID           uint64
	TeamID            uint64
	WarehouseID       uint64
	TakeTransactionID uint64
	ShopID            uint64
	UserID            uint64
	MarkedAt          *time.Time
	EndedAt           *time.Time
	LostAt            *time.Time
	CodAmount         float64
}

// ongoingReturnColumns is the RETURNING list of every listener's write.
const ongoingReturnColumns = `order_id, team_id, warehouse_id, take_transaction_id, shop_id, user_id, marked_at,
    ended_at, lost_at, cod_amount`

// jakartaDate is the Jakarta date of an instant, `YYYY-MM-DD` — the day a fact counts on
// (a-fact-counts-on-the-day-it-happened).
func jakartaDate(at time.Time) string {
	return at.In(jakarta).Format(lostDateLayout)
}

// lockTake takes the take's row lock — the one every writer of a return's report rows holds (the accept already does).
func lockTake(tx *gorm.DB, takeID uint64) error {
	var ids []uint64

	err := tx.
		Raw("SELECT id FROM inventory_transactions WHERE id = ? FOR UPDATE", takeID).
		Scan(&ids).
		Error
	if err != nil {
		return fmt.Errorf("lock the take %d: %w", takeID, err)
	}

	return nil
}

// returnTook is the take's units and value per product, netted per batch — a rolled-back take nets to nothing, as
// Ongoing Stock reads it (inventory_metric_ongoing.go): the units the order took at the batch price it took them at.
const returnTook = `
SELECT b.product_id, -SUM(n.units) AS units, -SUM(n.value) AS value
FROM (
    SELECT l.batch_id, SUM(l.change_count) AS units, SUM(l.change_valuation) AS value
    FROM batch_logs l
    WHERE l.transaction_id = @take
    GROUP BY l.batch_id
    HAVING SUM(l.change_count) < 0
) n
JOIN batches b ON b.id = n.batch_id
GROUP BY b.product_id`

// returnReportUpsert adds a fold's rows `src` (day, take, warehouse, product, team, shop, user, then the figure columns
// named in `cols`) onto the report: a row that exists keeps its figures and gains these.
func returnReportUpsert(cols []string, src string) string {
	list, adds := "", ""
	for _, c := range cols {
		list += ", " + c
		adds += fmt.Sprintf(",\n    %[1]s = inventory_return_reports.%[1]s + EXCLUDED.%[1]s", c)
	}

	return fmt.Sprintf(`
INSERT INTO inventory_return_reports (day, take_transaction_id, warehouse_id, product_id, team_id, shop_id, user_id%s)
%s
ON CONFLICT (day, take_transaction_id, warehouse_id, product_id) DO UPDATE SET
    team_id = EXCLUDED.team_id,
    shop_id = EXCLUDED.shop_id,
    user_id = EXCLUDED.user_id,
    last_updated = NOW()%s`, list, src, adds)
}

// The four folds' statements — each one statement over the rows its writer (or the mark) made known.
var (
	foldCreatedSQL = returnReportUpsert([]string{"created_count", "created_value", "created"}, `
SELECT CAST(@day AS date), @take, @warehouse, k.product_id, @team, @shop, @user, k.units, k.value, 1
FROM (`+returnTook+`) k`)

	foldCancelSQL = returnReportUpsert([]string{"cancel_count", "cancel_value", "cancelled"}, `
SELECT CAST(@day AS date), @take, @warehouse, k.product_id, @team, @shop, @user, k.units, k.value, 1
FROM (`+returnTook+`) k`)

	// The accept's rows from what its stock transaction just wrote: the sound units minted back (the return
	// transaction's batch rows, at the batches' price — the markup paid on a borrowed line, under the own product it
	// comes back as) and the door's rows (under the same product).
	foldAcceptSQL = returnReportUpsert([]string{
		"accepted_count", "accepted_value", "missing_count", "missing_value", "broken_count", "broken_value", "accepted",
	}, `
SELECT CAST(@day AS date), @take, @warehouse, f.product_id, @team, @shop, @user,
       SUM(f.accepted), SUM(f.accepted_value), SUM(f.missing), SUM(f.missing_value), SUM(f.broken), SUM(f.broken_value), 1
FROM (
    SELECT b.product_id, l.change_count AS accepted, l.change_valuation AS accepted_value,
           0::bigint AS missing, 0::float8 AS missing_value, 0::bigint AS broken, 0::float8 AS broken_value
    FROM batch_logs l
    JOIN batches b ON b.id = l.batch_id
    WHERE l.transaction_id = @returned AND l.change_count > 0
    UNION ALL
    SELECT p.return_product_id, 0, 0,
           CASE WHEN p.problem_type = 'missing' THEN p.count ELSE 0 END,
           CASE WHEN p.problem_type = 'missing' THEN p.total ELSE 0 END,
           CASE WHEN p.problem_type = 'broken' THEN p.count ELSE 0 END,
           CASE WHEN p.problem_type = 'broken' THEN p.total ELSE 0 END
    FROM order_return_problem_items p
    WHERE p.transaction_id = @returned
) f
GROUP BY f.product_id`)

	// The courier's ask over the accept's rows, by their units (sound + missing + broken — what each product brought to
	// the door), on the accept's day and warehouse.
	foldCodSQL = returnReportUpsert([]string{"cod_amount"}, `
SELECT a.day, a.take_transaction_id, a.warehouse_id, a.product_id, a.team_id, @shop, @user,
       CAST(@cod AS float8) * a.units::float8 / (SUM(a.units) OVER ())::float8
FROM (
    SELECT r.day, r.take_transaction_id, r.warehouse_id, r.product_id, r.team_id,
           r.accepted_count + r.missing_count + r.broken_count AS units
    FROM inventory_return_reports r
    WHERE r.take_transaction_id = @take AND r.accepted > 0
) a`)
)

// foldReturnAccept writes the accept's rows — called by OrderTransactionReturn in its stock transaction (which holds
// the take's lock) once the return transaction `returnedID` and its door rows are written. The order's shop and creator
// come off its row when the mark has arrived; otherwise the mark names them later (foldReturnMark).
func foldReturnAccept(tx *gorm.DB, takeID, returnedID, warehouseID, teamID uint64, at time.Time) error {
	var dims []struct {
		ShopID uint64
		UserID uint64
	}

	err := tx.
		Raw(`SELECT shop_id, user_id FROM inventory_ongoing_returns WHERE take_transaction_id = ? AND take_transaction_id > 0
			LIMIT 1`, takeID).
		Scan(&dims).
		Error
	if err != nil {
		return fmt.Errorf("the order's shop and creator: %w", err)
	}

	var shop, user uint64
	if len(dims) > 0 {
		shop, user = dims[0].ShopID, dims[0].UserID
	}

	err = tx.
		Exec(foldAcceptSQL, map[string]any{
			"day": jakartaDate(at), "take": takeID, "returned": returnedID, "warehouse": warehouseID, "team": teamID,
			"shop": shop, "user": user,
		}).
		Error
	if err != nil {
		return fmt.Errorf("fold the return's accept: %w", err)
	}

	return nil
}

// foldOf is the named arguments every fold off the order's row shares.
func foldOf(row ongoingReturnRow) map[string]any {
	return map[string]any{
		"take": row.TakeTransactionID, "warehouse": row.WarehouseID, "team": row.TeamID, "shop": row.ShopID,
		"user": row.UserID, "cod": row.CodAmount,
	}
}

// foldReturnMark folds what the MARK makes known, under the take's lock: created on the mark day; a lost end that
// arrived first — its cancel; an accept end that arrived first — its COD; and the order's shop and creator onto the
// rows the accept wrote before the mark arrived.
func foldReturnMark(tx *gorm.DB, row ongoingReturnRow) error {
	err := lockTake(tx, row.TakeTransactionID)
	if err != nil {
		return err
	}

	args := foldOf(row)
	args["day"] = jakartaDate(*row.MarkedAt)

	err = tx.Exec(foldCreatedSQL, args).Error
	if err != nil {
		return fmt.Errorf("fold the return's created: %w", err)
	}

	if row.LostAt != nil {
		err = foldReturnCancel(tx, row)
		if err != nil {
			return err
		}
	}

	if row.CodAmount != 0 {
		err = foldReturnCod(tx, row)
		if err != nil {
			return err
		}
	}

	err = tx.
		Exec(`UPDATE inventory_return_reports SET team_id = @team, shop_id = @shop, user_id = @user, last_updated = NOW()
			WHERE take_transaction_id = @take AND (team_id, shop_id, user_id) IS DISTINCT FROM (@team, @shop, @user)`, args).
		Error
	if err != nil {
		return fmt.Errorf("name the return's shop and creator: %w", err)
	}

	return nil
}

// foldReturnCancel folds a return that never arrived (`return → lost`) — the take's units again, as cancel, on the day
// it is marked, under the return warehouse. The caller holds the take's lock.
func foldReturnCancel(tx *gorm.DB, row ongoingReturnRow) error {
	args := foldOf(row)
	args["day"] = jakartaDate(*row.LostAt)

	err := tx.Exec(foldCancelSQL, args).Error
	if err != nil {
		return fmt.Errorf("fold the return's cancel: %w", err)
	}

	return nil
}

// foldReturnLost is the lost end's fold: the cancel, under the take's lock.
func foldReturnLost(tx *gorm.DB, row ongoingReturnRow) error {
	err := lockTake(tx, row.TakeTransactionID)
	if err != nil {
		return err
	}

	return foldReturnCancel(tx, row)
}

// foldReturnAcceptEnd is the accept end's fold: the courier's ask, under the take's lock — nothing when there was none.
func foldReturnAcceptEnd(tx *gorm.DB, row ongoingReturnRow) error {
	if row.CodAmount == 0 {
		return nil
	}

	err := lockTake(tx, row.TakeTransactionID)
	if err != nil {
		return err
	}

	return foldReturnCod(tx, row)
}

// foldReturnCod folds the courier's ask over the accept's rows. The caller holds the take's lock. An accept with no
// rows (none can: the stock half always runs before the accept's event) leaves the ask out, LOGGED.
func foldReturnCod(tx *gorm.DB, row ongoingReturnRow) error {
	res := tx.Exec(foldCodSQL, foldOf(row))
	if res.Error != nil {
		return fmt.Errorf("fold the return's COD: %w", res.Error)
	}

	if res.RowsAffected == 0 {
		slog.WarnContext(tx.Statement.Context, "a return's courier charge found no accepted rows to sit on — "+
			"Return Stock's accepted COD is short of it",
			slog.Uint64("order_id", row.OrderID),
			slog.Uint64("take_transaction_id", row.TakeTransactionID),
			slog.Float64("cod_amount", row.CodAmount),
		)
	}

	return nil
}

// foldAfter runs, in one transaction, `write` — the listener's statement on the order's row — and then `fold` on the row
// it left, when that write changed the row (a redelivery changes nothing and folds nothing) and the row has its mark and
// take (a row still waiting for its mark is folded by the mark when it arrives).
func (s *Service) foldAfter(
	ctx context.Context,
	write string,
	args map[string]any,
	fold func(tx *gorm.DB, row ongoingReturnRow) error,
) error {
	return s.db.
		WithContext(ctx).
		Transaction(func(tx *gorm.DB) error {
			var rows []ongoingReturnRow

			err := tx.
				Raw(write+"\nRETURNING "+ongoingReturnColumns, args).
				Scan(&rows).
				Error
			if err != nil {
				return err
			}

			if len(rows) == 0 || rows[0].MarkedAt == nil || rows[0].TakeTransactionID == 0 {
				// A redelivery, or a row still waiting for its mark (which folds this when it arrives).
				return nil
			}

			return fold(tx, rows[0])
		})
}
