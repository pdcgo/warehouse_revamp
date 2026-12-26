package san_table_mirroring

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"gorm.io/gorm"
)

const (
	trackSuffix = "_track"
	viewSuffix  = "_view"

	// Postgres silently CUTS identifiers at 63 bytes, so "<name>_track" past that would land on a
	// truncated name another table could share. Such a name is refused instead.
	maxIdentifierLength = 63

	configurationsTable = "configurations"
	trackedTablesTable  = "tracked_tables"

	maxDeletePercentName    = "max_delete_percent"
	defaultMaxDeletePercent = 10.0

	// lockSpace is the first key of every advisory lock the package takes, so its locks cannot meet
	// another package's single-key locks (san_testdb's migration lock, for one).
	lockSpaceSetup = "san_table_mirroring/setup"
	lockSpaceRun   = "san_table_mirroring/run"
)

// TrackedType is what a tracked_tables row tracks.
type TrackedType string

const (
	// TrackedTypeTable is a table, tracked by TrackTable.
	TrackedTypeTable TrackedType = "table"
	// TrackedTypeView is a tracked query, stored as a view by TrackWithQuery.
	TrackedTypeView TrackedType = "view"
)

// table is one tracked table and every name the package derives from it, already quoted.
type table struct {
	schema string // public
	name   string // users
	label  string // public.users — for errors and the run lock

	pk    string // id — the source's primary key column, unquoted
	src   string // "public"."users"
	pkCol string // "id"

	trackSchema string // "public_track"
	track       string // "public_track"."users_track"
	configs     string // "public_track"."configurations"
	tracked     string // "public_track"."tracked_tables"
}

type foundTable struct {
	SchemaName string `gorm:"column:schema_name"`
	TableName  string `gorm:"column:table_name"`
}

type keyColumn struct {
	Name string `gorm:"column:name"`
	Type string `gorm:"column:type"`
}

// resolveTable finds the table (a bare "users" follows the connection's search_path; "public.users"
// names the schema) and refuses it unless its primary key is ONE integer column
// (only-single-column-keys-are-supported). It creates nothing.
func resolveTable(db *gorm.DB, tablename string) (*table, error) {
	var found []foundTable

	err := db.
		Raw(
			`SELECT n.nspname::text AS schema_name, c.relname::text AS table_name
			FROM pg_class c
			JOIN pg_namespace n ON n.oid = c.relnamespace
			WHERE c.oid = to_regclass(?)`,
			tablename,
		).
		Scan(&found).
		Error
	if err != nil {
		return nil, fmt.Errorf("san_table_mirroring: resolve %q: %w", tablename, err)
	}

	if len(found) == 0 {
		return nil, fmt.Errorf("%w: %q", ErrTableNotFound, tablename)
	}

	schema := found[0].SchemaName
	name := found[0].TableName
	label := schema + "." + name

	var keys []keyColumn

	err = db.
		Raw(
			`SELECT a.attname::text AS name, a.atttypid::regtype::text AS type
			FROM pg_index i
			JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
			WHERE i.indrelid = to_regclass(?) AND i.indisprimary
			ORDER BY a.attnum`,
			pgx.Identifier{schema, name}.Sanitize(),
		).
		Scan(&keys).
		Error
	if err != nil {
		return nil, fmt.Errorf("san_table_mirroring: primary key of %s: %w", label, err)
	}

	switch {
	case len(keys) == 0:
		return nil, fmt.Errorf("%w: %s has no primary key", ErrUnsupportedTable, label)
	case len(keys) > 1:
		names := make([]string, 0, len(keys))
		for _, k := range keys {
			names = append(names, k.Name)
		}

		return nil, fmt.Errorf("%w: %s's primary key is (%s); only a one-column integer key is supported", ErrUnsupportedTable, label, strings.Join(names, ", "))
	}

	switch keys[0].Type {
	case "smallint", "integer", "bigint":
	default:
		return nil, fmt.Errorf("%w: %s's primary key %s is %s, not an integer", ErrUnsupportedTable, label, keys[0].Name, keys[0].Type)
	}

	if len(schema)+len(trackSuffix) > maxIdentifierLength {
		return nil, fmt.Errorf("%w: schema %q is too long for a track schema named %q (Postgres cuts names at %d bytes)", ErrUnsupportedTable, schema, schema+trackSuffix, maxIdentifierLength)
	}

	if len(name)+len(trackSuffix) > maxIdentifierLength {
		return nil, fmt.Errorf("%w: table %q is too long for a track table named %q (Postgres cuts names at %d bytes)", ErrUnsupportedTable, name, name+trackSuffix, maxIdentifierLength)
	}

	trackSchema := schema + trackSuffix

	return &table{
		schema:      schema,
		name:        name,
		label:       label,
		pk:          keys[0].Name,
		src:         pgx.Identifier{schema, name}.Sanitize(),
		pkCol:       pgx.Identifier{keys[0].Name}.Sanitize(),
		trackSchema: pgx.Identifier{trackSchema}.Sanitize(),
		track:       pgx.Identifier{trackSchema, name + trackSuffix}.Sanitize(),
		configs:     pgx.Identifier{trackSchema, configurationsTable}.Sanitize(),
		tracked:     pgx.Identifier{trackSchema, trackedTablesTable}.Sanitize(),
	}, nil
}

// trackedRow is one tracked_tables row.
type trackedRow struct {
	Name      string      `gorm:"column:name"`
	Type      TrackedType `gorm:"column:type"`
	QueryHash string      `gorm:"column:query_hash"`
}

type trackState struct {
	Shaped    bool `gorm:"column:shaped"`
	HasTrack  bool `gorm:"column:has_track"`
	HasObject bool `gorm:"column:has_object"`
}

// lookState reads, without creating anything, whether tracked has today's shape (name, type,
// query_hash) and whether track and object (a query's view; pass track again for a table) exist.
func lookState(db *gorm.DB, tracked, track, object string) (trackState, error) {
	var state trackState

	err := db.
		Raw(
			`SELECT
				EXISTS (SELECT 1 FROM pg_attribute
					WHERE attrelid = to_regclass(?) AND attname = 'query_hash' AND NOT attisdropped) AS shaped,
				to_regclass(?) IS NOT NULL AS has_track,
				to_regclass(?) IS NOT NULL AS has_object`,
			tracked,
			track,
			object,
		).
		Scan(&state).
		Error
	if err != nil {
		return state, fmt.Errorf("san_table_mirroring: look for %s: %w", track, err)
	}

	return state, nil
}

// trackedRows reads the tracked_tables rows with one of names. tracked must have today's shape.
func trackedRows(db *gorm.DB, tracked string, names ...string) ([]trackedRow, error) {
	var rows []trackedRow

	err := db.
		Raw(`SELECT name, type, query_hash FROM `+tracked+` WHERE name IN ? ORDER BY name`, names).
		Scan(&rows).
		Error
	if err != nil {
		return nil, fmt.Errorf("san_table_mirroring: read %s: %w", tracked, err)
	}

	return rows, nil
}

// ensureTrack creates the track schema, its configurations and tracked_tables, and this table's
// _track table, on the first call for the table (the-package-creates-its-track-schema), and registers
// the table in tracked_tables (type table, no query hash). A later call finds all of it and returns.
//
// It runs in its OWN short transaction, committed before the run starts: the handler's Ack usually
// writes on another connection, which could not see a track table created inside the run's open
// transaction. Two first calls racing are serialised by an advisory lock per track schema, because
// concurrent CREATE ... IF NOT EXISTS can still collide in Postgres.
//
// A table whose name is a tracked query's, or whose _track table would be a tracked query's
// ("<name>_view_track"), is refused with ErrUnsupportedTable; the transaction rolls back, so nothing is
// created.
func ensureTrack(db *gorm.DB, tb *table) error {
	state, err := lookState(db, tb.tracked, tb.track, tb.track)
	if err != nil {
		return err
	}

	if state.Shaped && state.HasTrack {
		rows, err := trackedRows(db, tb.tracked, tb.name)
		if err != nil {
			return err
		}

		if len(rows) == 1 && rows[0].Type == TrackedTypeTable {
			return nil
		}
	}

	err = db.Transaction(func(tx *gorm.DB) error {
		err := tx.
			Exec(`SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))`, lockSpaceSetup, tb.schema+trackSuffix).
			Error
		if err != nil {
			return err
		}

		err = ensureTrackSchema(tx, tb.schema)
		if err != nil {
			return err
		}

		var clash []trackedRow

		err = tx.
			Raw(
				`SELECT name, type, query_hash FROM `+tb.tracked+`
				WHERE type = ? AND (name = ? OR name || ? = ?)`,
				string(TrackedTypeView),
				tb.name,
				viewSuffix,
				tb.name,
			).
			Scan(&clash).
			Error
		if err != nil {
			return err
		}

		for _, c := range clash {
			if c.Name == tb.name {
				return fmt.Errorf("%w: %s: the name %q is a tracked query's", ErrUnsupportedTable, tb.label, tb.name)
			}

			return fmt.Errorf("%w: %s: its track table %s is the tracked query %q's", ErrUnsupportedTable, tb.label, tb.track, c.Name)
		}

		statements := []struct {
			sql  string
			args []any
		}{
			{sql: `CREATE TABLE IF NOT EXISTS ` + tb.track + ` (
				id bigint PRIMARY KEY,
				last_hash integer NOT NULL,
				last_change timestamptz NOT NULL
			)`},
			{
				sql:  `INSERT INTO ` + tb.tracked + ` (name, type, query_hash) VALUES (?, ?, '') ON CONFLICT (name) DO NOTHING`,
				args: []any{tb.name, string(TrackedTypeTable)},
			},
		}

		for _, s := range statements {
			err = tx.
				Exec(s.sql, s.args...).
				Error
			if err != nil {
				return err
			}
		}

		return nil
	})
	if err != nil {
		if errors.Is(err, ErrUnsupportedTable) {
			return err
		}

		return fmt.Errorf("san_table_mirroring: create the track tables of %s: %w", tb.label, err)
	}

	return nil
}

// ensureTrackSchema creates <watched>_track, its configurations (max_delete_percent seeded) and its
// tracked_tables, in tx, which must hold the schema's setup lock. A tracked_tables made by an earlier
// version (id, table_name) is brought up to today's shape (the-tracked-query-build-defaults-are-confirmed,
// default 1): table_name becomes name, and type (every row "table") and query_hash ("") are added, so
// both end alike.
func ensureTrackSchema(tx *gorm.DB, watched string) error {
	trackSchema := watched + trackSuffix
	schema := pgx.Identifier{trackSchema}.Sanitize()
	configs := pgx.Identifier{trackSchema, configurationsTable}.Sanitize()
	tracked := pgx.Identifier{trackSchema, trackedTablesTable}.Sanitize()

	statements := []struct {
		sql  string
		args []any
	}{
		{sql: `CREATE SCHEMA IF NOT EXISTS ` + schema},
		{sql: `CREATE TABLE IF NOT EXISTS ` + configs + ` (
			id bigserial PRIMARY KEY,
			name text NOT NULL UNIQUE,
			value text NOT NULL
		)`},
		{
			sql:  `INSERT INTO ` + configs + ` (name, value) VALUES (?, ?) ON CONFLICT (name) DO NOTHING`,
			args: []any{maxDeletePercentName, strconv.FormatFloat(defaultMaxDeletePercent, 'f', -1, 64)},
		},
		{sql: `CREATE TABLE IF NOT EXISTS ` + tracked + ` (
			id bigserial PRIMARY KEY,
			name text NOT NULL UNIQUE,
			type text NOT NULL CHECK (type IN ('table', 'view')),
			query_hash text NOT NULL DEFAULT ''
		)`},
	}

	for _, s := range statements {
		err := tx.
			Exec(s.sql, s.args...).
			Error
		if err != nil {
			return err
		}
	}

	var old struct {
		HasTableName  bool `gorm:"column:has_table_name"`
		HasConstraint bool `gorm:"column:has_constraint"`
	}

	err := tx.
		Raw(
			`SELECT
				EXISTS (SELECT 1 FROM pg_attribute
					WHERE attrelid = to_regclass(?) AND attname = 'table_name' AND NOT attisdropped) AS has_table_name,
				EXISTS (SELECT 1 FROM pg_constraint
					WHERE conrelid = to_regclass(?) AND conname = 'tracked_tables_table_name_key') AS has_constraint`,
			tracked,
			tracked,
		).
		Scan(&old).
		Error
	if err != nil {
		return err
	}

	if !old.HasTableName {
		return nil
	}

	upgrade := []string{
		`ALTER TABLE ` + tracked + ` RENAME COLUMN table_name TO name`,
		`ALTER TABLE ` + tracked + ` ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'table' CHECK (type IN ('table', 'view'))`,
		`ALTER TABLE ` + tracked + ` ALTER COLUMN type DROP DEFAULT`,
		`ALTER TABLE ` + tracked + ` ADD COLUMN IF NOT EXISTS query_hash text NOT NULL DEFAULT ''`,
	}

	if old.HasConstraint {
		upgrade = append(upgrade, `ALTER TABLE `+tracked+` RENAME CONSTRAINT tracked_tables_table_name_key TO tracked_tables_name_key`)
	}

	for _, sql := range upgrade {
		err = tx.
			Exec(sql).
			Error
		if err != nil {
			return fmt.Errorf("bring %s up to name, type, query_hash: %w", tracked, err)
		}
	}

	return nil
}

// rowStruct returns the struct type a T is (T itself, or what T points to). T must be one of the two.
func rowStruct[T any]() (reflect.Type, error) {
	var zero T

	typ := reflect.TypeOf(zero)
	if typ == nil {
		return nil, fmt.Errorf("san_table_mirroring: T must be a struct or a pointer to one")
	}

	elem := typ
	if elem.Kind() == reflect.Pointer {
		elem = elem.Elem()
	}

	if elem.Kind() != reflect.Struct {
		return nil, fmt.Errorf("san_table_mirroring: T must be a struct or a pointer to one, not %s", typ)
	}

	return elem, nil
}

// idReader returns a function that reads the primary key out of a T, through the GORM field mapped to
// the source's key column. T must be a struct or a pointer to one, with a field for that column.
func idReader[T any](db *gorm.DB, column string) (func(T) (int64, error), error) {
	elem, err := rowStruct[T]()
	if err != nil {
		return nil, err
	}

	stmt := &gorm.Statement{DB: db}

	err = stmt.Parse(reflect.New(elem).Interface())
	if err != nil {
		return nil, fmt.Errorf("san_table_mirroring: read %s: %w", elem, err)
	}

	field := stmt.Schema.LookUpField(column)
	if field == nil {
		return nil, fmt.Errorf("san_table_mirroring: %s has no field for the primary key column %q", elem, column)
	}

	typ := reflect.TypeOf((*T)(nil)).Elem()

	return func(row T) (int64, error) {
		rv := reflect.ValueOf(&row).Elem()
		if rv.Kind() == reflect.Pointer && rv.IsNil() {
			return 0, fmt.Errorf("san_table_mirroring: a nil %s was scanned", typ)
		}

		value, _ := field.ValueOf(context.Background(), rv)

		return toInt64(value)
	}, nil
}

func toInt64(value any) (int64, error) {
	rv := reflect.ValueOf(value)
	for rv.IsValid() && rv.Kind() == reflect.Pointer {
		if rv.IsNil() {
			return 0, fmt.Errorf("san_table_mirroring: the primary key field is nil")
		}

		rv = rv.Elem()
	}

	switch rv.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return rv.Int(), nil
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return int64(rv.Uint()), nil
	default:
		return 0, fmt.Errorf("san_table_mirroring: the primary key field holds %v, not an integer", value)
	}
}
