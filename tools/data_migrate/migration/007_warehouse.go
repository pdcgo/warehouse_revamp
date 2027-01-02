package migration

import (
	"context"
	"fmt"
	"log/slog"
	"strings"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

type WarehouseRack struct {
	OldRackID     uint
	WarehouseName string
	TeamCode      string
	RackName      string
}

// warehouseRacksQuery is what `migrate racks` tracks, one row per live old rack. Added to the query: r.id as the
// identifier (the old system never kept a rack name unique in its warehouse), and the warehouse's team code to find
// the new team — an old warehouse IS its team (same id), but renaming a warehouse renames only the warehouse, so its
// name can differ from the team name `migrate teams` carried over. A var only so a test can point it at scratch
// tables.
var warehouseRacksQuery = san_table_mirroring.TrackedQuery{
	Name: "public.migrate_racks",
	Query: `select
	r.id as old_rack_id,
	w.name as warehouse_name,
	t.team_code,
	r.name as rack_name
from racks r
join warehouses w on w.id = r.warehouse_id
join teams t on t.id = w.id
where
	r.deleted != true`,
	IdentifierField: []string{"old_rack_id"},
}

// rackCode is the old rack name as the new rack's code, the way inventory_service saves one (trimmed, lowercase), cut
// to the 32 characters it takes.
func rackCode(name string) (string, bool) {
	return cut(strings.ToLower(strings.TrimSpace(name)), 32)
}

// rackCodeKey is one code in one warehouse.
type rackCodeKey struct {
	teamCode string
	code     string
}

// cutCollisions is every code that two different old names in one warehouse are cut to: neither can have it. One name
// held by several old racks (any case) is one rack, not a collision.
func cutCollisions(racks []*WarehouseRack) map[rackCodeKey]bool {
	names := map[rackCodeKey]map[string]bool{}

	for _, rack := range racks {
		code, _ := rackCode(rack.RackName)
		key := rackCodeKey{teamCode: rack.TeamCode, code: code}

		if names[key] == nil {
			names[key] = map[string]bool{}
		}

		names[key][strings.ToLower(strings.TrimSpace(rack.RackName))] = true
	}

	collisions := map[rackCodeKey]bool{}

	for key, seen := range names {
		if len(seen) > 1 {
			collisions[key] = true
		}
	}

	return collisions
}

// RackMigrationAction is `data_migrate migrate racks`.
type RackMigrationAction cli.ActionFunc

func NewRackMigrationAction(
	migrationDB *database.MigrationDatabase,
	rackServiceClient inventoryv1connect.RackServiceClient,
	teamServiceClient teamv1connect.TeamServiceClient,
) RackMigrationAction {
	db := migrationDB.Old()

	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		// Every live old rack first, read whole: whether a cut code is free depends on the warehouse's other racks.
		all := []*WarehouseRack{}

		err := db.WithContext(ctx).Raw(warehouseRacksQuery.Query).Scan(&all).Error
		if err != nil {
			return fmt.Errorf("reading the old racks: %w", err)
		}

		collisions := cutCollisions(all)

		// The new teams by code, read once.
		teams := map[string]*teamv1.TeamRowItem{}

		for page := uint32(1); ; page++ {
			res, err := teamServiceClient.TeamList(ctx, connect.NewRequest(&teamv1.TeamListRequest{
				DataRequest: []teamv1.TeamListDataType{teamv1.TeamListDataType_TEAM_LIST_DATA_TYPE_TEAM},
				Page:        &commonv1.CommonPagination{Page: page, Limit: 200},
			}))
			if err != nil {
				return fmt.Errorf("reading the new teams: %w", err)
			}

			for _, item := range res.Msg.GetItems() {
				for _, row := range item.GetTeam().GetMapData() {
					teams[row.GetTeamCode()] = row
				}
			}

			if page >= res.Msg.GetPageInfo().GetTotalPage() {
				break
			}
		}

		query := warehouseRacksQuery

		return san_table_mirroring.TrackWithQuery(ctx, db, &query, func(ctx context.Context, change san_table_mirroring.Change[*WarehouseRack]) error {
			// Deleted in the old system: the new rack stays (the new system deletes a rack only at zero stock).
			if change.Change == san_table_mirroring.ChangeTypeDeleted {
				slog.Info("rack removed from the old system, the new rack is kept", "key", change.Key)
				return change.Ack(db)
			}

			// Acked before, so migrated before: a rename is not copied — its new code would make a second rack.
			if change.Change == san_table_mirroring.ChangeTypeModified {
				slog.Info("rack edited in the old system after its migration, not copied", "key", change.Key)
				return change.Ack(db)
			}

			rack := change.Data

			// Not acked in any of these: fixed in the old system or the new one, the next run takes it.
			team := teams[rack.TeamCode]
			if team == nil {
				slog.Warn("warehouse not in the new system yet: run `migrate teams` first", "warehouse", rack.WarehouseName, "team", rack.TeamCode, "rack", rack.OldRackID)
				return nil
			}

			if team.GetType() != teamv1.TeamType_TEAM_TYPE_WAREHOUSE {
				slog.Warn("the warehouse's team is not a warehouse in the new system", "warehouse", rack.WarehouseName, "team", rack.TeamCode, "type", team.GetType(), "rack", rack.OldRackID)
				return nil
			}

			code, codeCut := rackCode(rack.RackName)
			if code == "" {
				slog.Warn("rack has no name for its code", "warehouse", rack.WarehouseName, "rack", rack.OldRackID)
				return nil
			}

			if collisions[rackCodeKey{teamCode: rack.TeamCode, code: code}] {
				slog.Warn("rack name over 32 characters, cut to a code another rack of the warehouse is cut to too", "warehouse", rack.WarehouseName, "rack", rack.OldRackID, "name", rack.RackName, "code", code)
				return nil
			}

			if codeCut {
				slog.Warn("rack name over 32 characters, its code is cut (the name is kept)", "warehouse", rack.WarehouseName, "rack", rack.OldRackID, "code", code)
			}

			name, nameCut := cut(strings.TrimSpace(rack.RackName), 200)
			if nameCut {
				slog.Warn("rack name over 200 characters, cut", "warehouse", rack.WarehouseName, "rack", rack.OldRackID)
			}

			slog.Info("create rack", "warehouse", rack.WarehouseName, "team", rack.TeamCode, "code", code)

			_, err := rackServiceClient.RackCreate(ctx, connect.NewRequest(&inventoryv1.RackCreateRequest{
				TeamId: team.GetId(),
				Code:   code,
				Name:   name,
			}))
			if err != nil {
				refusal, ok := san_refusal.Of[*inventoryv1.InventoryServiceError](err)

				// Made by an earlier run (its tracking reset), another old rack of the same name, or a rack the
				// new warehouse already had.
				if ok && refusal.GetRackCodeTaken() != nil {
					slog.Info("rack code already taken in the warehouse, counted as migrated", "warehouse", rack.WarehouseName, "rack", rack.OldRackID, "code", code)
					return change.Ack(db)
				}

				return fmt.Errorf("rack %d (%s in %s): %w", rack.OldRackID, code, rack.TeamCode, err)
			}

			return change.Ack(db)
		})
	}
}
