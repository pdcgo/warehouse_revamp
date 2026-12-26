package san_table_mirroring_test

import (
	"context"
	"errors"
	"fmt"
	"log"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"gorm.io/gorm"
)

// These examples compile with the package's tests but do not run: each needs the old database. The
// runnable programs are in examples/.

var (
	ctx   = context.Background()
	oldDB *gorm.DB // the OLD database, where the track schema lives
)

// Membership maps the query's columns, as GORM maps a table's. It needs no ID.
type Membership struct {
	UserID int64
	TeamID int64
	Role   string
}

// A join table, which TrackTable refuses (its key is two columns), tracked through a query whose
// identifier is those two columns. Every change carries them as Key.
func ExampleTrackWithQuery() {
	q := &san_table_mirroring.TrackedQuery{
		Name:            "public.memberships", // stored as public_track.memberships_view
		Query:           `SELECT user_id, team_id, role FROM public.user_teams WHERE deleted_at IS NULL`,
		IdentifierField: []string{"user_id", "team_id"},
	}

	err := san_table_mirroring.TrackWithQuery[*Membership](ctx, oldDB, q,
		func(ctx context.Context, change san_table_mirroring.Change[*Membership]) error {
			userID, teamID := change.Key[0], change.Key[1] // int64, in IdentifierField order

			switch change.Change {
			case san_table_mirroring.ChangeTypeDeleted:
				// gone from the query's result: deleted, or no longer matching its WHERE
				fmt.Println("remove", userID, teamID)
			default:
				fmt.Println("upsert", userID, teamID, change.Data.Role)
			}

			return change.Ack(oldDB)
		})

	switch {
	case errors.Is(err, san_table_mirroring.ErrStillRunning):
		// the previous run still goes: skip this tick
	case errors.Is(err, san_table_mirroring.ErrUnsupportedQuery):
		log.Fatal(err) // fix the query; retrying will not help
	case err != nil:
		log.Print(err)
	}
}

// Before the old system drops or retypes a column the view reads (or drops a table it reads), the view
// has to go; the next TrackWithQuery makes it again and sends every row new.
func ExampleTrackWithQueryDrop() {
	err := san_table_mirroring.TrackWithQueryDrop(ctx, oldDB, "public.memberships")
	if errors.Is(err, san_table_mirroring.ErrStillRunning) {
		log.Print("a run is going: try again once it ends")

		return
	}

	if err != nil {
		log.Fatal(err)
	}
}

// What one schema tracks: its tables and its tracked queries.
func ExampleTrackTableList() {
	list, err := san_table_mirroring.TrackTableList(ctx, oldDB, "public")
	if err != nil {
		log.Fatal(err)
	}

	for _, t := range list {
		fmt.Printf("%-20s %-5s %8d rows, last ack %s\n", t.Name, t.Type, t.Rows, t.LastAck.Format("2006-01-02 15:04"))
	}
}
