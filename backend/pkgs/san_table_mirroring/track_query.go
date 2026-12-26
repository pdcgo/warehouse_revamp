package san_table_mirroring

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"
)

// TrackedQuery names a query whose rows TrackWithQuery tracks (a-query-is-tracked-like-a-table).
type TrackedQuery struct {
	// Name is "schema.name", or a bare "name" in the connection's current schema (the first schema of
	// its search_path that exists), as for tables. The query is stored in <schema>_track as the view
	// <name>_view, and its acknowledged rows in <name>_view_track (a-tracked-query-is-a-stored-view).
	Name string
	// Query is a SELECT. A change to it — spacing included — or to IdentifierField starts the query over:
	// its view and track table are made again and every row arrives new (a-changed-query-starts-over-fresh).
	Query string
	// IdentifierField names the one or more columns of the query's result that identify a row; each
	// change carries their values as Key, in this order (a-tracked-query-has-a-several-column-identifier).
	// The query's author keeps them unique and never NULL (the-caller-keeps-a-query-identifier-unique).
	IdentifierField []string
}

const (
	cursorChanged = "san_tm_changed"
	cursorDeleted = "san_tm_deleted"

	// metaPrefix starts the package's own columns in a run's statements; a query's result may not use it.
	metaPrefix = "san_tm_"
)

// query is one tracked query and every name the package derives from it, already quoted.
type query struct {
	schema string // public
	name   string // active_users
	label  string // public.active_users — for errors and the run lock

	sql  string   // the query, trailing semicolons cut
	hash string   // sha256 of the query as given and its identifier
	ids  []string // the identifier columns, unquoted

	keyCols     []string // the identifier columns, quoted
	trackSchema string   // "public_track"
	view        string   // "public_track"."active_users_view"
	track       string   // "public_track"."active_users_view_track"
	configs     string   // "public_track"."configurations"
	tracked     string   // "public_track"."tracked_tables"

	// shape tags a run's FETCH statements with the view's and the track table's oids. The driver caches a
	// statement's result columns by its text, per connection, and a cursor's columns are the view's: a
	// view made again (a changed query, or a drop and a SELECT * that now finds a column more) must not
	// meet the columns cached for the one before.
	shape string
}

// queryNames derives every name of the query schema.name. ok is false when one of them is past
// Postgres's 63 bytes — such a query can never be tracked.
func queryNames(schema, name string) (*query, bool) {
	if len(schema)+len(trackSuffix) > maxIdentifierLength || len(name)+len(viewSuffix)+len(trackSuffix) > maxIdentifierLength {
		return nil, false
	}

	trackSchema := schema + trackSuffix

	return &query{
		schema:      schema,
		name:        name,
		label:       schema + "." + name,
		trackSchema: pgx.Identifier{trackSchema}.Sanitize(),
		view:        pgx.Identifier{trackSchema, name + viewSuffix}.Sanitize(),
		track:       pgx.Identifier{trackSchema, name + viewSuffix + trackSuffix}.Sanitize(),
		configs:     pgx.Identifier{trackSchema, configurationsTable}.Sanitize(),
		tracked:     pgx.Identifier{trackSchema, trackedTablesTable}.Sanitize(),
	}, true
}

// splitName reads "schema.name" or a bare "name" the way Postgres reads a qualified name
// (parse_ident: unquoted parts fold to lower case, quoted ones are kept). A bare name takes the
// connection's current schema.
func splitName(db *gorm.DB, name string) (string, string, error) {
	if strings.TrimSpace(name) == "" {
		return "", "", fmt.Errorf("%w: a tracked query needs a Name", ErrUnsupportedQuery)
	}

	var parts []string

	err := db.
		Raw(`SELECT p FROM unnest(parse_ident(?)) WITH ORDINALITY AS t(p, i) ORDER BY i`, name).
		Scan(&parts).
		Error
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "22023" {
			return "", "", fmt.Errorf("%w: name %q: %s", ErrUnsupportedQuery, name, pgErr.Message)
		}

		return "", "", fmt.Errorf("san_table_mirroring: read the name %q: %w", name, err)
	}

	switch len(parts) {
	case 1:
		var current string

		err = db.
			Raw(`SELECT COALESCE(current_schema(), '')`).
			Scan(&current).
			Error
		if err != nil {
			return "", "", fmt.Errorf("san_table_mirroring: read the current schema: %w", err)
		}

		if current == "" {
			return "", "", fmt.Errorf("%w: %q names no schema, and the connection's search_path has none", ErrUnsupportedQuery, name)
		}

		return current, parts[0], nil
	case 2:
		return parts[0], parts[1], nil
	default:
		return "", "", fmt.Errorf("%w: name %q is neither \"schema.name\" nor \"name\"", ErrUnsupportedQuery, name)
	}
}

// queryHash is what a changed query is told by: the query exactly as given and its identifier
// (a-changed-query-starts-over-fresh).
func queryHash(q *TrackedQuery) string {
	raw, _ := json.Marshal([]any{q.Query, q.IdentifierField})
	sum := sha256.Sum256(raw)

	return hex.EncodeToString(sum[:])
}

// resolveQuery checks a TrackedQuery and derives its names, creating nothing and running nothing of
// the query. Its result's columns are checked where the view is made (makeQuery), inside the
// transaction that rolls back on a refusal.
func resolveQuery(db *gorm.DB, q *TrackedQuery) (*query, error) {
	if q == nil {
		return nil, fmt.Errorf("%w: no TrackedQuery", ErrUnsupportedQuery)
	}

	schema, name, err := splitName(db, q.Name)
	if err != nil {
		return nil, err
	}

	qr, ok := queryNames(schema, name)
	if !ok {
		return nil, fmt.Errorf("%w: %s.%s is too long for a view %q and its track table (Postgres cuts names at %d bytes)", ErrUnsupportedQuery, schema, name, name+viewSuffix+trackSuffix, maxIdentifierLength)
	}

	var exists bool

	err = db.
		Raw(`SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = ?)`, schema).
		Scan(&exists).
		Error
	if err != nil {
		return nil, fmt.Errorf("san_table_mirroring: look for schema %q: %w", schema, err)
	}

	if !exists {
		return nil, fmt.Errorf("%w: %s: there is no schema %q", ErrUnsupportedQuery, qr.label, schema)
	}

	qr.sql = strings.TrimRight(strings.TrimSpace(q.Query), "; \t\r\n")
	if qr.sql == "" {
		return nil, fmt.Errorf("%w: %s has no Query", ErrUnsupportedQuery, qr.label)
	}

	if len(q.IdentifierField) == 0 {
		return nil, fmt.Errorf("%w: %s names no IdentifierField", ErrUnsupportedQuery, qr.label)
	}

	seen := map[string]bool{}
	for _, id := range q.IdentifierField {
		if id == "" || seen[id] {
			return nil, fmt.Errorf("%w: %s: IdentifierField %q is empty or listed twice", ErrUnsupportedQuery, qr.label, q.IdentifierField)
		}

		seen[id] = true
	}

	qr.hash = queryHash(q)
	qr.ids = append([]string(nil), q.IdentifierField...)

	for _, id := range qr.ids {
		qr.keyCols = append(qr.keyCols, pgx.Identifier{id}.Sanitize())
	}

	return qr, nil
}

type viewColumn struct {
	Name string `gorm:"column:name"`
	Type string `gorm:"column:type"`
}

// ensureQuery makes the query's view and track table, and its tracked_tables row (type view, its
// hash), when they are missing or the hash differs — a changed query is dropped and made again from
// scratch (a-changed-query-starts-over-fresh). A later call with the same query finds all of it and
// returns.
//
// Like ensureTrack, it commits on its own before the run starts, under the track schema's setup lock;
// it also takes the query's run lock, so a query is never made again under a running run
// (ErrStillRunning). Anything refused rolls the transaction back: the track schema, and a query tracked
// before, stay as they were.
func ensureQuery(db *gorm.DB, qr *query) error {
	state, err := lookState(db, qr.tracked, qr.track, qr.view)
	if err != nil {
		return err
	}

	if state.Shaped && state.HasTrack && state.HasObject {
		rows, err := trackedRows(db, qr.tracked, qr.name)
		if err != nil {
			return err
		}

		if len(rows) == 1 && rows[0].Type == TrackedTypeView && rows[0].QueryHash == qr.hash {
			return nil
		}
	}

	err = db.Transaction(func(tx *gorm.DB) error {
		err := tx.
			Exec(`SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))`, lockSpaceSetup, qr.schema+trackSuffix).
			Error
		if err != nil {
			return err
		}

		err = tryRunLock(tx, qr.label)
		if err != nil {
			return err
		}

		err = ensureTrackSchema(tx, qr.schema)
		if err != nil {
			return err
		}

		rows, err := trackedRows(tx, qr.tracked, qr.name, qr.name+viewSuffix)
		if err != nil {
			return err
		}

		for _, r := range rows {
			switch {
			case r.Name == qr.name && r.Type == TrackedTypeTable:
				return fmt.Errorf("%w: %s: the name %q is a tracked table's", ErrUnsupportedQuery, qr.label, qr.name)
			case r.Name == qr.name+viewSuffix && r.Type == TrackedTypeTable:
				return fmt.Errorf("%w: %s: its track table %s is the tracked table %q's", ErrUnsupportedQuery, qr.label, qr.track, r.Name)
			case r.Name == qr.name && r.QueryHash == qr.hash:
				// Made by a call that raced this one: nothing to do if it is all there.
				state, err := lookState(tx, qr.tracked, qr.track, qr.view)
				if err != nil {
					return err
				}

				if state.HasTrack && state.HasObject {
					return nil
				}
			}
		}

		return makeQuery(tx, qr)
	})
	if err != nil {
		if errors.Is(err, ErrUnsupportedQuery) || errors.Is(err, ErrStillRunning) {
			return err
		}

		return fmt.Errorf("san_table_mirroring: set up the tracked query %s: %w", qr.label, err)
	}

	return nil
}

// makeQuery drops what the query had (its view, its track table) and makes them again from qr: the
// view from the query, the track table keyed on the identifier columns with their types in the view.
// The tracked_tables row gets type view and the new hash.
//
// The view's columns are checked here, once the view is made: an IdentifierField column the result
// lacks (the-tracked-query-build-defaults-are-confirmed, default 7), a column returned twice, a column
// named like the package's own. Each is refused with ErrUnsupportedQuery, and the caller's transaction
// rolls back, so nothing is created and a query tracked before stays as it was. Checked on the view,
// not by running the query: a probe's result columns would be cached by the driver against its text,
// and the same text over a table that gained a column then fails with "cached plan must not change
// result type".
func makeQuery(tx *gorm.DB, qr *query) error {
	drops := []string{
		`DROP VIEW IF EXISTS ` + qr.view,
		`DROP TABLE IF EXISTS ` + qr.track,
	}

	for _, sql := range drops {
		err := tx.
			Exec(sql).
			Error
		if err != nil {
			return err
		}
	}

	err := tx.
		Exec(`CREATE VIEW ` + qr.view + ` AS ` + qr.sql).
		Error
	if err != nil {
		// 42701: the result names a column twice, which no view can hold.
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "42701" {
			return fmt.Errorf("%w: %s returns a column twice: %s", ErrUnsupportedQuery, qr.label, pgErr.Message)
		}

		return fmt.Errorf("create the view %s: %w", qr.view, err)
	}

	var columns []viewColumn

	err = tx.
		Raw(
			`SELECT attname::text AS name, format_type(atttypid, atttypmod) AS type
			FROM pg_attribute
			WHERE attrelid = to_regclass(?) AND attnum > 0 AND NOT attisdropped
			ORDER BY attnum`,
			qr.view,
		).
		Scan(&columns).
		Error
	if err != nil {
		return err
	}

	types := map[string]string{}
	names := make([]string, 0, len(columns))

	for _, c := range columns {
		if strings.HasPrefix(c.Name, metaPrefix) {
			return fmt.Errorf("%w: %s returns the column %q; names starting %q are the package's own", ErrUnsupportedQuery, qr.label, c.Name, metaPrefix)
		}

		types[c.Name] = c.Type
		names = append(names, c.Name)
	}

	defs := make([]string, 0, len(qr.ids)+2)

	for i, id := range qr.ids {
		typ, ok := types[id]
		if !ok {
			return fmt.Errorf("%w: %s has no column %q for its IdentifierField (it returns %s)", ErrUnsupportedQuery, qr.label, id, strings.Join(names, ", "))
		}

		defs = append(defs, qr.keyCols[i]+` `+typ)
	}

	defs = append(defs,
		`last_hash integer NOT NULL`,
		`last_change timestamptz NOT NULL`,
		`PRIMARY KEY (`+strings.Join(qr.keyCols, ", ")+`)`,
	)

	err = tx.
		Exec(`CREATE TABLE ` + qr.track + ` (` + strings.Join(defs, ", ") + `)`).
		Error
	if err != nil {
		return fmt.Errorf("create the track table %s: %w", qr.track, err)
	}

	err = tx.
		Exec(
			`INSERT INTO `+qr.tracked+` (name, type, query_hash) VALUES (?, ?, ?)
			ON CONFLICT (name) DO UPDATE SET type = EXCLUDED.type, query_hash = EXCLUDED.query_hash`,
			qr.name,
			string(TrackedTypeView),
			qr.hash,
		).
		Error
	if err != nil {
		return err
	}

	return nil
}

// TrackWithQuery sends every row of a named query that changed since its last Ack to handler, one
// Change at a time: first the new and modified rows in identifier order, then the deleted ones
// (a-query-is-tracked-like-a-table). A change carries the row's identifier as Key (its ID is 0) and the
// row as Data. A row that stops matching the query (a WHERE it no longer meets) arrives deleted, with
// Key only and the zero Data. A row the handler does not Ack is sent again by the next run.
//
// The query is stored as the view <schema>_track.<name>_view and its acknowledged rows in
// <name>_view_track (a-tracked-query-is-a-stored-view). While the view exists, the old system cannot
// change the type of, or drop, a column it reads, nor drop a table it reads: call TrackWithQueryDrop
// before such a migration.
//
// T is a struct (or pointer to one) whose fields map the query's columns the way GORM maps a table's;
// it needs no ID. Columns T does not map are still hashed.
//
// One run, in order:
//  1. the first call (or a call with a changed query or IdentifierField) makes the view and the track
//     table, committed on their own; a changed query starts over, so every row arrives new
//     (a-changed-query-starts-over-fresh);
//  2. the query's advisory lock: held by an earlier run (or a TrackWithQueryDrop) → ErrStillRunning,
//     nothing read;
//  3. the session settings that change how a row prints are pinned;
//  4. the delete guard, exactly as for tables → *TooManyDeletesError, and NOTHING is sent;
//  5. new and modified rows, read ONCE through a cursor, pageSize rows per fetch
//     (a-tracked-query-is-read-once-per-run);
//  6. deleted rows, from a second cursor.
//
// The package does not check that an identifier is unique (the-caller-keeps-a-query-identifier-unique);
// a NULL in an identifier column stops the run with an error naming it.
//
// Refused with ErrUnsupportedQuery, and nothing created or changed: no Name, Query or IdentifierField,
// an IdentifierField column the query's result lacks, a column returned twice or named san_tm_…, a
// name too long or already a tracked table's, a schema that does not exist. SQL Postgres itself
// refuses (a table the query reads is missing) comes back as Postgres's error, also with nothing made.
func TrackWithQuery[T any](
	ctx context.Context,
	db *gorm.DB,
	q *TrackedQuery,
	handler func(ctx context.Context, change Change[T]) error,
) error {
	if handler == nil {
		return fmt.Errorf("san_table_mirroring: TrackWithQuery needs a handler")
	}

	db = db.WithContext(ctx)

	_, err := rowStruct[T]()
	if err != nil {
		return err
	}

	qr, err := resolveQuery(db, q)
	if err != nil {
		return err
	}

	err = ensureQuery(db, qr)
	if err != nil {
		return err
	}

	return db.Transaction(func(tx *gorm.DB) error {
		return runQuery(ctx, tx, qr, handler)
	})
}

func runQuery[T any](
	ctx context.Context,
	tx *gorm.DB,
	qr *query,
	handler func(ctx context.Context, change Change[T]) error,
) error {
	err := tryRunLock(tx, qr.label)
	if err != nil {
		return err
	}

	// Made again or dropped by another caller between ensureQuery and the lock: this run's T and
	// identifier may no longer fit the view.
	rows, err := trackedRows(tx, qr.tracked, qr.name)
	if err != nil {
		return err
	}

	if len(rows) != 1 || rows[0].Type != TrackedTypeView || rows[0].QueryHash != qr.hash {
		return fmt.Errorf("san_table_mirroring: %s was changed or dropped by another caller as this run started; nothing was sent", qr.label)
	}

	var oids struct {
		View  int64 `gorm:"column:view_oid"`
		Track int64 `gorm:"column:track_oid"`
	}

	err = tx.
		Raw(`SELECT to_regclass(?)::oid::bigint AS view_oid, to_regclass(?)::oid::bigint AS track_oid`, qr.view, qr.track).
		Scan(&oids).
		Error
	if err != nil {
		return fmt.Errorf("san_table_mirroring: look for %s: %w", qr.view, err)
	}

	qr.shape = fmt.Sprintf(" /* view %d, track %d */", oids.View, oids.Track)

	err = tx.
		Exec(pinnedSettings).
		Error
	if err != nil {
		return fmt.Errorf("san_table_mirroring: pin the session settings: %w", err)
	}

	limit, err := maxDeletePercent(tx, qr.configs)
	if err != nil {
		return err
	}

	// The deleted rows' cursor opens first: its first fetch carries the guard's two counts, so the guard
	// is checked before anything is sent, and the query is still read only once more for the changes.
	err = tx.
		Exec(`DECLARE ` + cursorDeleted + ` NO SCROLL CURSOR FOR ` + deletedQueryStatement(qr)).
		Error
	if err != nil {
		return fmt.Errorf("san_table_mirroring: find the deleted rows of %s: %w", qr.label, err)
	}

	first, err := fetchDeleted(tx, qr)
	if err != nil {
		return err
	}

	var count deleteCount
	if len(first) > 0 {
		count = deleteCount{Tracked: first[0].tracked, Deleted: first[0].deleted}
	}

	err = checkDeletes(qr.label, qr.configs, count, limit)
	if err != nil {
		return err
	}

	err = sendQueryChanged(ctx, tx, qr, handler)
	if err != nil {
		return err
	}

	err = sendQueryDeleted(ctx, tx, qr, handler, first)
	if err != nil {
		return err
	}

	// Closed, not left to the transaction's end: a caller's own outer transaction may run a query
	// twice, and a cursor of the same name would still be open.
	err = tx.
		Exec(`CLOSE ` + cursorDeleted).
		Error
	if err != nil {
		return fmt.Errorf("san_table_mirroring: close the cursor of %s: %w", qr.label, err)
	}

	return nil
}

// changedQueryStatement reads the WHOLE query once (a-tracked-query-is-read-once-per-run): every row
// of the view, hashed, joined to the track table by the identifier, keeping only the rows that are new
// or differ, in identifier order. A join, never a correlated lookup per row: the view may be a query
// the identifier cannot narrow (a window function, a GROUP BY), which must not run once per row.
//
// Its columns are the view's own, then the package's: san_tm_current_hash, san_tm_k0..n (the
// identifier again, for Key), san_tm_last_hash and san_tm_is_new. The row is hashed through the alias
// san_tm_row, so no column of the view can shadow the whole-row reference.
func changedQueryStatement(qr *query) string {
	keys := make([]string, 0, len(qr.keyCols))
	join := make([]string, 0, len(qr.keyCols))
	order := make([]string, 0, len(qr.keyCols))

	for i, col := range qr.keyCols {
		keys = append(keys, `san_tm_q.`+col+` AS `+metaPrefix+`k`+strconv.Itoa(i))
		join = append(join, `san_tm_tr.`+col+` = san_tm_q.`+col)
		order = append(order, `san_tm_q.`+col)
	}

	return `SELECT san_tm_q.*, ` + strings.Join(keys, ", ") + `,
			COALESCE(san_tm_tr.last_hash, 0) AS san_tm_last_hash,
			san_tm_tr.last_hash IS NULL AS san_tm_is_new
		FROM (SELECT san_tm_row.*, hashtext(san_tm_row::text) AS san_tm_current_hash FROM ` + qr.view + ` AS san_tm_row) AS san_tm_q
		LEFT JOIN ` + qr.track + ` AS san_tm_tr ON ` + strings.Join(join, " AND ") + `
		WHERE san_tm_tr.last_hash IS DISTINCT FROM san_tm_q.san_tm_current_hash
		ORDER BY ` + strings.Join(order, ", ")
}

// deletedQueryStatement returns the tracked identifiers the query no longer returns, in identifier
// order, each with its last hash, the count of them and the count of tracked rows (the delete guard's
// two numbers, so the guard needs no statement of its own). NOT EXISTS plans as an anti-join, which
// reads the view once.
func deletedQueryStatement(qr *query) string {
	keys := make([]string, 0, len(qr.keyCols))
	match := make([]string, 0, len(qr.keyCols))
	order := make([]string, 0, len(qr.keyCols))

	for i, col := range qr.keyCols {
		keys = append(keys, `san_tm_tr.`+col+` AS `+metaPrefix+`k`+strconv.Itoa(i))
		match = append(match, `san_tm_row.`+col+` = san_tm_tr.`+col)
		order = append(order, `san_tm_tr.`+col)
	}

	return `SELECT ` + strings.Join(keys, ", ") + `,
			san_tm_tr.last_hash AS san_tm_last_hash,
			count(*) OVER () AS san_tm_deleted,
			(SELECT count(*) FROM ` + qr.track + `) AS san_tm_tracked
		FROM ` + qr.track + ` AS san_tm_tr
		WHERE NOT EXISTS (SELECT 1 FROM ` + qr.view + ` AS san_tm_row WHERE ` + strings.Join(match, " AND ") + `)
		ORDER BY ` + strings.Join(order, ", ")
}

type deletedKey struct {
	key      []any
	lastHash int
	deleted  int64
	tracked  int64
}

// fetchDeleted fetches the next pageSize rows of the deleted rows' cursor.
func fetchDeleted(tx *gorm.DB, qr *query) ([]deletedKey, error) {
	rows, err := tx.
		Raw(`FETCH ` + strconv.Itoa(pageSize) + ` FROM ` + cursorDeleted + qr.shape).
		Rows()
	if err != nil {
		return nil, fmt.Errorf("san_table_mirroring: find the deleted rows of %s: %w", qr.label, err)
	}

	defer rows.Close()

	var out []deletedKey

	for rows.Next() {
		d := deletedKey{key: make([]any, len(qr.ids))}

		dest := make([]any, 0, len(qr.ids)+3)
		for i := range d.key {
			dest = append(dest, &d.key[i])
		}

		dest = append(dest, &d.lastHash, &d.deleted, &d.tracked)

		err = rows.Scan(dest...)
		if err != nil {
			return nil, fmt.Errorf("san_table_mirroring: read the deleted rows of %s: %w", qr.label, err)
		}

		out = append(out, d)
	}

	err = rows.Err()
	if err != nil {
		return nil, fmt.Errorf("san_table_mirroring: find the deleted rows of %s: %w", qr.label, err)
	}

	return out, nil
}

// sendQueryDeleted hands over the deleted rows: first the batch the guard already fetched, then the
// rest of the cursor.
func sendQueryDeleted[T any](
	ctx context.Context,
	tx *gorm.DB,
	qr *query,
	handler func(ctx context.Context, change Change[T]) error,
	batch []deletedKey,
) error {
	for {
		for _, d := range batch {
			var zero T

			err := handler(ctx, Change[T]{
				Key:      d.key,
				Change:   ChangeTypeDeleted,
				LastHash: d.lastHash,
				Data:     zero,
				track:    qr.track,
				keyCols:  qr.keyCols,
			})
			if err != nil {
				return fmt.Errorf("san_table_mirroring: %s key %v: %w", qr.label, d.key, err)
			}
		}

		if len(batch) < pageSize {
			return nil
		}

		err := ctx.Err()
		if err != nil {
			return err
		}

		batch, err = fetchDeleted(tx, qr)
		if err != nil {
			return err
		}
	}
}

// queryMeta is the package's own columns of one changed row.
type queryMeta struct {
	key         []any
	currentHash int
	lastHash    int
	isNew       bool
}

// metaRows lets ONE row scan into both a T (through GORM, which maps T's fields to the view's columns)
// and the package's own columns: GORM hands every column a destination, and Scan swaps in the
// package's for the san_tm_ columns, which no field of T maps.
type metaRows struct {
	*sql.Rows

	keyAt  []int
	hashAt int
	lastAt int
	newAt  int

	got []queryMeta
}

func (r *metaRows) Scan(dest ...any) error {
	m := queryMeta{key: make([]any, len(r.keyAt))}

	for i, at := range r.keyAt {
		dest[at] = &m.key[i]
	}

	dest[r.hashAt] = &m.currentHash
	dest[r.lastAt] = &m.lastHash
	dest[r.newAt] = &m.isNew

	err := r.Rows.Scan(dest...)
	if err != nil {
		return err
	}

	r.got = append(r.got, m)

	return nil
}

// sendQueryChanged opens the cursor over changedQueryStatement and hands over its rows, pageSize per
// fetch.
func sendQueryChanged[T any](
	ctx context.Context,
	tx *gorm.DB,
	qr *query,
	handler func(ctx context.Context, change Change[T]) error,
) error {
	err := tx.
		Exec(`DECLARE ` + cursorChanged + ` NO SCROLL CURSOR FOR ` + changedQueryStatement(qr)).
		Error
	if err != nil {
		return fmt.Errorf("san_table_mirroring: read %s: %w", qr.label, err)
	}

	fetch := `FETCH ` + strconv.Itoa(pageSize) + ` FROM ` + cursorChanged + qr.shape
	scanner := tx.Session(&gorm.Session{NewDB: true})

	for {
		err = ctx.Err()
		if err != nil {
			return err
		}

		batch, metas, err := fetchChanged[T](tx, scanner, fetch, qr)
		if err != nil {
			return err
		}

		for i, data := range batch {
			m := metas[i]

			for k, v := range m.key {
				if v == nil {
					return fmt.Errorf("san_table_mirroring: %s returned a NULL in its identifier column %q; nothing more was sent", qr.label, qr.ids[k])
				}
			}

			change := Change[T]{
				Key:         m.key,
				Change:      ChangeTypeModified,
				CurrentHash: m.currentHash,
				LastHash:    m.lastHash,
				Data:        data,
				track:       qr.track,
				keyCols:     qr.keyCols,
			}
			if m.isNew {
				change.Change = ChangeTypeNew
			}

			err = handler(ctx, change)
			if err != nil {
				return fmt.Errorf("san_table_mirroring: %s key %v: %w", qr.label, m.key, err)
			}
		}

		if len(batch) < pageSize {
			break
		}
	}

	err = tx.
		Exec(`CLOSE ` + cursorChanged).
		Error
	if err != nil {
		return fmt.Errorf("san_table_mirroring: close the cursor of %s: %w", qr.label, err)
	}

	return nil
}

// fetchChanged fetches the next pageSize changed rows: each into a T, through GORM's own scan (so T maps
// the columns exactly as a table's rows do), and its identifier, hashes and new flag beside it.
func fetchChanged[T any](tx, scanner *gorm.DB, fetch string, qr *query) ([]T, []queryMeta, error) {
	rows, err := tx.
		Raw(fetch).
		Rows()
	if err != nil {
		return nil, nil, fmt.Errorf("san_table_mirroring: read %s: %w", qr.label, err)
	}

	defer rows.Close()

	columns, err := rows.Columns()
	if err != nil {
		return nil, nil, fmt.Errorf("san_table_mirroring: read %s: %w", qr.label, err)
	}

	at := map[string]int{}
	for i, c := range columns {
		at[c] = i
	}

	mr := &metaRows{Rows: rows}

	for i := range qr.ids {
		mr.keyAt = append(mr.keyAt, at[metaPrefix+"k"+strconv.Itoa(i)])
	}

	mr.hashAt = at[metaPrefix+"current_hash"]
	mr.lastAt = at[metaPrefix+"last_hash"]
	mr.newAt = at[metaPrefix+"is_new"]

	var batch []T

	s := scanner.Model(&batch)
	s.Statement.Dest = &batch
	s.Statement.ReflectValue = reflect.ValueOf(&batch).Elem()

	err = s.Statement.Parse(&batch)
	if err != nil {
		return nil, nil, fmt.Errorf("san_table_mirroring: read T for %s: %w", qr.label, err)
	}

	for _, c := range columns {
		if strings.HasPrefix(c, metaPrefix) && s.Statement.Schema.LookUpField(c) != nil {
			return nil, nil, fmt.Errorf("san_table_mirroring: T has a field for %q, one of the package's own columns", c)
		}
	}

	gorm.Scan(mr, s, 0)

	if s.Error != nil {
		return nil, nil, fmt.Errorf("san_table_mirroring: read %s: %w", qr.label, s.Error)
	}

	if len(batch) != len(mr.got) {
		return nil, nil, fmt.Errorf("san_table_mirroring: read %s: %d rows but %d identifiers", qr.label, len(batch), len(mr.got))
	}

	return batch, mr.got, nil
}
