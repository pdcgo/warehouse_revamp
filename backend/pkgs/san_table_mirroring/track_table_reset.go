package san_table_mirroring

import (
	"context"
	"fmt"

	"gorm.io/gorm"
)

// TrackTableReset starts one table's tracking over (a-table-is-started-over-with-tracktablereset): it
// empties the table's <schema>_track.<table>_track, so the next TrackTable sends every row as new — the
// caller's writes must be upserts. Nothing counts as deleted on that run, so the delete guard does not
// trip. The table keeps its tracked_tables row.
//
// It takes the run's per-table lock (an-overlapping-run-skips-the-table) without waiting, in the
// transaction that empties the track table: a run still holding it → ErrStillRunning, wrapped with the
// table, and nothing is emptied. A run that starts while the reset holds the lock gets ErrStillRunning.
//
// An Ack landing AFTER the reset — a handler's late Ack, a caller's final AckAll flush — writes its row
// back, and that row is then not sent as new. Reset while no job runs on the table.
//
// tablename is resolved and refused exactly as TrackTable does (ErrTableNotFound, ErrUnsupportedTable)
// before anything is touched. A table with no track table yet has nothing to empty: nil, and nothing is
// created.
func TrackTableReset(ctx context.Context, db *gorm.DB, tablename string) error {
	db = db.WithContext(ctx)

	tb, err := resolveTable(db, tablename)
	if err != nil {
		return err
	}

	return db.Transaction(func(tx *gorm.DB) error {
		err := tryRunLock(tx, tb.label)
		if err != nil {
			return err
		}

		var exists bool

		err = tx.
			Raw(`SELECT to_regclass(?) IS NOT NULL`, tb.track).
			Scan(&exists).
			Error
		if err != nil {
			return fmt.Errorf("san_table_mirroring: look for %s: %w", tb.track, err)
		}

		if !exists {
			return nil
		}

		// DELETE, not TRUNCATE: TRUNCATE waits for every open reader of the track table (an operator's
		// psql session counting it), while DELETE waits only for a concurrent Ack of the same row.
		err = tx.
			Exec(`DELETE FROM ` + tb.track).
			Error
		if err != nil {
			return fmt.Errorf("san_table_mirroring: empty %s: %w", tb.track, err)
		}

		return nil
	})
}
