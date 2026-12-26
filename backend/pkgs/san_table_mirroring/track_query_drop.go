package san_table_mirroring

import (
	"context"
	"fmt"

	"gorm.io/gorm"
)

// TrackWithQueryDrop stops tracking a query (a-query-is-tracked-like-a-table): it drops the query's
// view <schema>_track.<name>_view, its track table <name>_view_track and its tracked_tables row. After
// it, the old system can again alter or drop what the view read, and a later TrackWithQuery under the
// same name starts over: every row arrives new.
//
// name is "schema.name" or a bare "name", read as TrackWithQuery reads TrackedQuery.Name. It takes the
// query's run lock without waiting, in the transaction that drops: a run still holding it →
// ErrStillRunning, and nothing is dropped. A name nothing tracks returns nil and touches nothing; a name
// tracked as a TABLE is refused with ErrUnsupportedQuery (stop tracking a table by hand, README
// Operations).
func TrackWithQueryDrop(ctx context.Context, db *gorm.DB, name string) error {
	db = db.WithContext(ctx)

	schema, qname, err := splitName(db, name)
	if err != nil {
		return err
	}

	qr, ok := queryNames(schema, qname)
	if !ok {
		return nil
	}

	state, err := lookState(db, qr.tracked, qr.track, qr.view)
	if err != nil {
		return err
	}

	// No tracked_tables, or one of an earlier version's shape, which holds no query.
	if !state.Shaped {
		return nil
	}

	return db.Transaction(func(tx *gorm.DB) error {
		err := tryRunLock(tx, qr.label)
		if err != nil {
			return err
		}

		rows, err := trackedRows(tx, qr.tracked, qr.name)
		if err != nil {
			return err
		}

		if len(rows) == 0 {
			return nil
		}

		if rows[0].Type != TrackedTypeView {
			return fmt.Errorf("%w: %s is a tracked table, not a query; TrackWithQueryDrop drops only queries", ErrUnsupportedQuery, qr.label)
		}

		statements := []struct {
			sql  string
			args []any
		}{
			{sql: `DROP VIEW IF EXISTS ` + qr.view},
			{sql: `DROP TABLE IF EXISTS ` + qr.track},
			{
				sql:  `DELETE FROM ` + qr.tracked + ` WHERE name = ? AND type = ?`,
				args: []any{qr.name, string(TrackedTypeView)},
			},
		}

		for _, s := range statements {
			err = tx.
				Exec(s.sql, s.args...).
				Error
			if err != nil {
				return fmt.Errorf("san_table_mirroring: drop the tracked query %s: %w", qr.label, err)
			}
		}

		return nil
	})
}
