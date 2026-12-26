// Package san_table_mirroring reports the rows of a Postgres table — or of a named query — that changed
// since the caller last acknowledged them — new, modified or deleted — by hashing every row with
// hashtext(row::text) and comparing that with the hash stored when the row was last acknowledged.
//
// Spec: docs/technical/packages/table_mirroring/context.md (owner) and its context_decision.md. It is a
// building block for a SCHEDULED job that mirrors the old system's database into revamp
// (the-mirror-runs-on-a-schedule):
//
//	err = san_table_mirroring.TrackTable[*User](ctx, oldDB, "public.users",
//		func(ctx context.Context, change san_table_mirroring.Change[*User]) error {
//			// write change.Data (or remove change.ID) on your side, then:
//			return change.Ack(oldDB)
//		})
//
// A query is tracked the same way (a-query-is-tracked-like-a-table): TrackWithQuery stores it as a view
// in the track schema and tracks the view's rows by the identifier columns the caller names; its changes
// carry Key instead of ID. TrackWithQueryDrop removes one, TrackTableList lists what a schema tracks.
//
// What it keeps, for a tracked schema S, INSIDE the tracked database
// (the-track-schema-lives-in-the-old-database):
//
//	S_track.configurations          id, name (unique), value — max_delete_percent lives here
//	S_track.tracked_tables          id, name (unique), type (table / view), query_hash
//	S_track.<table>_track           id (the source row's id), last_hash, last_change
//	S_track.<query>_view            a tracked query, stored as a view
//	S_track.<query>_view_track      the identifier columns, last_hash, last_change
//
// The package creates them itself on the first call for a table or query
// (the-package-creates-its-track-schema), so the database role it connects with must be allowed to
// create a schema there. A track schema made by an earlier version (tracked_tables with table_name) is
// brought up to today's shape by the next call that sets anything up.
//
// Usage, the errors and what a scheduler does with each, and the operator's steps: README.md beside
// this file. Runnable programs (one change at a time, batched, a scheduled job): examples/.
//
// Delivery is AT LEAST ONCE. Ack writes to the tracked database while the handler's own write usually
// goes somewhere else, so a crash between the two sends the same change again on the next run. A handler
// must be safe to repeat — an upsert by ID (or Key), a delete that tolerates "already gone".
package san_table_mirroring

import (
	"errors"
	"fmt"
	"strings"

	"gorm.io/gorm"
)

// ChangeType says what happened to a row since it was last acknowledged.
type ChangeType string

const (
	// ChangeTypeNew is a row the track table has never acknowledged.
	ChangeTypeNew ChangeType = "new"
	// ChangeTypeModified is a row whose hash differs from the acknowledged one. A soft delete (a
	// deleted_at being set) arrives as this — the row is still there, it just changed.
	ChangeTypeModified ChangeType = "modified"
	// ChangeTypeDeleted is an acknowledged row that is no longer in the source table (a hard delete), or
	// no longer in a tracked query's result (it stopped matching the query's WHERE, say).
	ChangeTypeDeleted ChangeType = "deleted"
)

// Change is one changed row, handed to TrackTable's or TrackWithQuery's handler.
type Change[T any] struct {
	// ID is a table row's primary key (only-single-column-keys-are-supported). 0 on a tracked query's
	// change, which carries Key instead.
	ID uint64
	// Key is a tracked query's identifier: the values of its IdentifierField columns, in that order, as
	// the database returned them (int64, string, time.Time, ...)
	// (a-tracked-query-has-a-several-column-identifier). nil on a table's change.
	Key    []any
	Change ChangeType

	// CurrentHash is hashtext(row::text) as the row is now. 0 for a deleted row.
	CurrentHash int
	// LastHash is the hash stored by the last Ack. 0 for a new row.
	LastHash int

	// Data is the row as it is NOW. The package keeps no earlier version: a caller that needs the
	// "before" keeps its own copy (the-caller-keeps-the-before). For a deleted row there is nothing left
	// to read, so Data is the zero value of T and ID (or Key) is all there is.
	Data T

	// track is the quoted "<schema>_track"."<table>_track" (or "<query>_view_track") this change
	// acknowledges into.
	track string
	// keyCols are a tracked query's quoted identifier columns; nil for a table, keyed on id.
	keyCols []string
}

// ackKey returns the track table's key columns (quoted) and this change's values for them.
func (c Change[T]) ackKey() ([]string, []any) {
	if c.keyCols == nil {
		return []string{"id"}, []any{int64(c.ID)}
	}

	return c.keyCols, c.Key
}

// label names the change's row in an error: "id 7", or "key [7 12]".
func (c Change[T]) label() string {
	if c.keyCols == nil {
		return fmt.Sprintf("id %d", c.ID)
	}

	return fmt.Sprintf("key %v", c.Key)
}

// Ack records the change as handled, so the next run does not send it again:
//   - new / modified: stores CurrentHash — the hash read when the change was SENT, never a fresh one,
//     so an edit made while the handler ran still differs next time and is sent again;
//   - deleted: removes the track row, so the same id (or key) coming back later arrives as new.
//
// db must reach the TRACKED database (the one TrackTable or TrackWithQuery was given, or a transaction
// on it).
func (c Change[T]) Ack(db *gorm.DB) error {
	if c.track == "" {
		return ErrNotFromTrackTable
	}

	cols, values := c.ackKey()
	if len(values) != len(cols) {
		return ErrNotFromTrackTable
	}

	var err error

	switch c.Change {
	case ChangeTypeNew, ChangeTypeModified:
		args := append(append(make([]any, 0, len(values)+1), values...), c.CurrentHash)

		err = db.
			Exec(
				`INSERT INTO `+c.track+` (`+strings.Join(cols, ", ")+`, last_hash, last_change) VALUES (`+placeholders(len(cols)+1)+`, now())
				ON CONFLICT (`+strings.Join(cols, ", ")+`) DO UPDATE SET last_hash = EXCLUDED.last_hash, last_change = EXCLUDED.last_change`,
				args...,
			).
			Error
	case ChangeTypeDeleted:
		where := make([]string, 0, len(cols))
		for _, col := range cols {
			where = append(where, col+` = ?`)
		}

		err = db.
			Exec(`DELETE FROM `+c.track+` WHERE `+strings.Join(where, ` AND `), values...).
			Error
	default:
		return fmt.Errorf("san_table_mirroring: ack of unknown change type %q", c.Change)
	}

	if err != nil {
		return fmt.Errorf("san_table_mirroring: ack %s %s: %w", c.track, c.label(), err)
	}

	return nil
}

// placeholders returns "?, ?, ?" for n values.
func placeholders(n int) string {
	return strings.TrimSuffix(strings.Repeat("?, ", n), ", ")
}

// ackChunk is how many rows one AckAll statement writes. A tracked query with many identifier columns
// writes fewer, so a statement stays under Postgres's 65,535 parameters.
const ackChunk = 5000

const maxParameters = 60000

// AckAll acknowledges many changes in a few statements, in one transaction — what Ack does, batched.
// Ack is one round trip per change (≈1 ms here, so ≈17 minutes for a first run of a million rows); a
// handler can instead collect its changes, write them on its side in a batch, then AckAll them, and
// flush the rest after TrackTable (or TrackWithQuery) returns. Changes from several tables and queries
// may be mixed. If the same row appears twice, the later change wins.
func AckAll[T any](db *gorm.DB, changes []Change[T]) error {
	if len(changes) == 0 {
		return nil
	}

	type key struct {
		track string
		row   string
	}

	last := make(map[key]Change[T], len(changes))
	order := make([]key, 0, len(changes))

	for _, c := range changes {
		if c.track == "" {
			return ErrNotFromTrackTable
		}

		cols, values := c.ackKey()
		if len(values) != len(cols) {
			return ErrNotFromTrackTable
		}

		switch c.Change {
		case ChangeTypeNew, ChangeTypeModified, ChangeTypeDeleted:
		default:
			return fmt.Errorf("san_table_mirroring: ack of unknown change type %q", c.Change)
		}

		k := key{track: c.track, row: rowKey(values)}
		if _, seen := last[k]; !seen {
			order = append(order, k)
		}

		last[k] = c
	}

	type batch struct {
		cols    []string
		upserts [][]any // the key values, then the hash
		byID    bool    // a table's track, keyed on id
		deletes [][]any // the key values
	}

	tracks := []string{}
	byTrack := map[string]*batch{}

	for _, k := range order {
		c := last[k]
		cols, values := c.ackKey()

		b := byTrack[k.track]
		if b == nil {
			b = &batch{cols: cols, byID: c.keyCols == nil}
			byTrack[k.track] = b
			tracks = append(tracks, k.track)
		}

		if c.Change == ChangeTypeDeleted {
			b.deletes = append(b.deletes, values)
		} else {
			b.upserts = append(b.upserts, append(append(make([]any, 0, len(values)+1), values...), c.CurrentHash))
		}
	}

	err := db.Transaction(func(tx *gorm.DB) error {
		for _, track := range tracks {
			b := byTrack[track]
			cols := strings.Join(b.cols, ", ")
			chunk := min(ackChunk, maxParameters/(len(b.cols)+1))

			for start := 0; start < len(b.upserts); start += chunk {
				rows := b.upserts[start:min(start+chunk, len(b.upserts))]

				values := make([]string, 0, len(rows))
				args := make([]any, 0, len(rows)*(len(b.cols)+1))

				for _, row := range rows {
					values = append(values, `(`+placeholders(len(row))+`, now())`)
					args = append(args, row...)
				}

				err := tx.
					Exec(
						`INSERT INTO `+track+` (`+cols+`, last_hash, last_change) VALUES `+strings.Join(values, ", ")+`
						ON CONFLICT (`+cols+`) DO UPDATE SET last_hash = EXCLUDED.last_hash, last_change = EXCLUDED.last_change`,
						args...,
					).
					Error
				if err != nil {
					return err
				}
			}

			err := ackDeletes(tx, track, b.cols, b.byID, b.deletes)
			if err != nil {
				return err
			}
		}

		return nil
	})
	if err != nil {
		return fmt.Errorf("san_table_mirroring: ack %d changes: %w", len(changes), err)
	}

	return nil
}

// ackDeletes removes the track rows of acknowledged deletions, a chunk per statement: by id for a
// table, by the identifier columns for a tracked query.
func ackDeletes(tx *gorm.DB, track string, cols []string, byID bool, keys [][]any) error {
	if byID {
		ids := make([]any, 0, len(keys))
		for _, k := range keys {
			ids = append(ids, k[0])
		}

		for start := 0; start < len(ids); start += ackChunk {
			err := tx.
				Exec(`DELETE FROM `+track+` WHERE id IN ?`, ids[start:min(start+ackChunk, len(ids))]).
				Error
			if err != nil {
				return err
			}
		}

		return nil
	}

	chunk := min(ackChunk, maxParameters/len(cols))

	for start := 0; start < len(keys); start += chunk {
		rows := keys[start:min(start+chunk, len(keys))]

		tuples := make([]string, 0, len(rows))
		args := make([]any, 0, len(rows)*len(cols))

		for _, row := range rows {
			tuples = append(tuples, `(`+placeholders(len(row))+`)`)
			args = append(args, row...)
		}

		err := tx.
			Exec(`DELETE FROM `+track+` WHERE (`+strings.Join(cols, ", ")+`) IN (`+strings.Join(tuples, ", ")+`)`, args...).
			Error
		if err != nil {
			return err
		}
	}

	return nil
}

// rowKey folds a row's key values into a map key, the type kept so 7 and "7" stay apart.
func rowKey(values []any) string {
	var b strings.Builder

	for _, v := range values {
		fmt.Fprintf(&b, "%T=%#v\x00", v, v)
	}

	return b.String()
}

var (
	// ErrStillRunning: the previous run for this table (or query) still holds its lock, so this run
	// scanned, sent and acknowledged nothing (an-overlapping-run-skips-the-table). A scheduler logs it as
	// a skip. TrackTableReset and TrackWithQueryDrop return it too when a run holds the lock: nothing was
	// emptied or dropped.
	ErrStillRunning = errors.New("san_table_mirroring: the previous run for this table is still going")

	// ErrUnsupportedTable: the table's primary key is not ONE integer column, its name is too long for
	// its track name, or its name (or track table) is already a tracked query's. Nothing was created
	// (only-single-column-keys-are-supported).
	ErrUnsupportedTable = errors.New("san_table_mirroring: table not supported")

	// ErrUnsupportedQuery: a tracked query that can never be tracked as given — an IdentifierField column
	// its result lacks, no identifier, a bad or too long name, a name already a tracked table's. Nothing
	// was created or changed.
	ErrUnsupportedQuery = errors.New("san_table_mirroring: query not supported")

	// ErrTableNotFound: the name does not resolve to a table.
	ErrTableNotFound = errors.New("san_table_mirroring: table not found")

	// ErrTooManyDeletes: matched by every *TooManyDeletesError.
	ErrTooManyDeletes = errors.New("san_table_mirroring: too many rows deleted")

	// ErrNotFromTrackTable: Ack on a Change that neither TrackTable nor TrackWithQuery sent.
	ErrNotFromTrackTable = errors.New("san_table_mirroring: ack of a change TrackTable did not send")
)

// TooManyDeletesError: the run found more deletions than the guard allows, so it sent NOTHING — no new,
// no modified, no deleted (deletes-are-reported-and-a-mass-delete-stops-the-run). The likely cause is a
// table caught half-empty (truncated and being refilled, or restored). A genuine purge goes through by
// raising max_delete_percent in ConfigTable for one run (the-delete-guard-is-ten-percent-over-fifty).
type TooManyDeletesError struct {
	Table        string  // schema.table, or schema.name of a tracked query
	Deletions    int64   // tracked rows no longer in the source
	Tracked      int64   // tracked rows before the run
	LimitPercent float64 // max_delete_percent in force
	ConfigTable  string  // where max_delete_percent lives
}

func (e *TooManyDeletesError) Error() string {
	return fmt.Sprintf(
		"san_table_mirroring: %s: %d of %d tracked rows are gone (%.1f%%), over max_delete_percent %g — nothing was sent; raise max_delete_percent in %s to let it through",
		e.Table,
		e.Deletions,
		e.Tracked,
		float64(e.Deletions)*100/float64(e.Tracked),
		e.LimitPercent,
		e.ConfigTable,
	)
}

func (e *TooManyDeletesError) Unwrap() error {
	return ErrTooManyDeletes
}
