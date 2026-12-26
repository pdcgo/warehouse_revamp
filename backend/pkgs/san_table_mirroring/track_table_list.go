package san_table_mirroring

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"
)

// TrackedTable is one entry of TrackTableList: a table or a tracked query of one schema.
type TrackedTable struct {
	// Name is the table's name, or the tracked query's Name, without the schema.
	Name string
	// Type is TrackedTypeTable or TrackedTypeView (a tracked query).
	Type TrackedType
	// QueryHash is a tracked query's hash (the query as given and its identifier); "" for a table.
	QueryHash string
	// Rows is how many rows its track table holds: the rows acknowledged and not deleted since.
	Rows int64
	// LastAck is the newest acknowledgement (the track table's newest last_change); zero when it holds
	// no row.
	LastAck time.Time
}

type trackCount struct {
	Rows    int64      `gorm:"column:rows"`
	LastAck *time.Time `gorm:"column:last_ack"`
}

// TrackTableList lists what the package tracks in schema — its tables and its tracked queries — from
// <schema>_track.tracked_tables, each with how many rows its track table holds and the newest
// acknowledgement (the-tracked-list-is-read-with-tracktablelist). The list is ordered by Name.
//
// schema is read as Postgres reads a name (unquoted folds to lower case). A schema never tracked gives
// an empty list and no error; nothing is created. It takes no lock, so it may show a run half-way.
func TrackTableList(ctx context.Context, db *gorm.DB, schema string) ([]TrackedTable, error) {
	db = db.WithContext(ctx)

	var parts []string

	err := db.
		Raw(`SELECT p FROM unnest(parse_ident(?)) WITH ORDINALITY AS t(p, i) ORDER BY i`, schema).
		Scan(&parts).
		Error
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "22023" {
			return nil, fmt.Errorf("san_table_mirroring: %q is not a schema name: %s", schema, pgErr.Message)
		}

		return nil, fmt.Errorf("san_table_mirroring: read the schema name %q: %w", schema, err)
	}

	if len(parts) != 1 {
		return nil, fmt.Errorf("san_table_mirroring: %q is not a schema name", schema)
	}

	list := []TrackedTable{}

	if len(parts[0])+len(trackSuffix) > maxIdentifierLength {
		return list, nil
	}

	trackSchema := parts[0] + trackSuffix
	tracked := pgx.Identifier{trackSchema, trackedTablesTable}.Sanitize()

	var found struct {
		Exists bool `gorm:"column:found"`
		Shaped bool `gorm:"column:shaped"`
	}

	err = db.
		Raw(
			`SELECT
				to_regclass(?) IS NOT NULL AS found,
				EXISTS (SELECT 1 FROM pg_attribute
					WHERE attrelid = to_regclass(?) AND attname = 'query_hash' AND NOT attisdropped) AS shaped`,
			tracked,
			tracked,
		).
		Scan(&found).
		Error
	if err != nil {
		return nil, fmt.Errorf("san_table_mirroring: look for %s: %w", tracked, err)
	}

	if !found.Exists {
		return list, nil
	}

	// A tracked_tables of an earlier version's shape (id, table_name) lists tables only; it is not
	// brought up to today's shape here, since a list creates and changes nothing.
	read := `SELECT name, type, query_hash FROM ` + tracked
	if !found.Shaped {
		read = `SELECT table_name AS name, 'table' AS type, '' AS query_hash FROM ` + tracked
	}

	var rows []trackedRow

	err = db.
		Raw(read).
		Scan(&rows).
		Error
	if err != nil {
		return nil, fmt.Errorf("san_table_mirroring: read %s: %w", tracked, err)
	}

	for _, r := range rows {
		trackName := r.Name + trackSuffix
		if r.Type == TrackedTypeView {
			trackName = r.Name + viewSuffix + trackSuffix
		}

		entry := TrackedTable{Name: r.Name, Type: r.Type, QueryHash: r.QueryHash}
		track := pgx.Identifier{trackSchema, trackName}.Sanitize()

		var exists bool

		err = db.
			Raw(`SELECT to_regclass(?) IS NOT NULL`, track).
			Scan(&exists).
			Error
		if err != nil {
			return nil, fmt.Errorf("san_table_mirroring: look for %s: %w", track, err)
		}

		// A track table dropped by hand (README Operations) has no rows to count.
		if exists {
			var count trackCount

			err = db.
				Raw(`SELECT count(*) AS rows, max(last_change) AS last_ack FROM ` + track).
				Scan(&count).
				Error
			if err != nil {
				return nil, fmt.Errorf("san_table_mirroring: count %s: %w", track, err)
			}

			entry.Rows = count.Rows
			if count.LastAck != nil {
				entry.LastAck = *count.LastAck
			}
		}

		list = append(list, entry)
	}

	sort.Slice(list, func(i, j int) bool {
		return list[i].Name < list[j].Name
	})

	return list, nil
}
