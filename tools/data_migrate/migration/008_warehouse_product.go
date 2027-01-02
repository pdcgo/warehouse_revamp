package migration

import (
	"context"
	"fmt"
	"log/slog"
	"strings"

	"github.com/urfave/cli/v3"
	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

type WarehouseProduct struct {
	OldWarehouseProductID uint
	WarehouseName         string
	WarehouseTeamCode     string
	ProductTeamName       string
	ProductCode           string
}

// warehouseProductsQuery is what `migrate warehouse-products` tracks: one row per old (warehouse, product) link whose
// product `migrate products` copies. Added to the query: wp.id as the identifier, the warehouse's team code (an old
// warehouse IS its team; a renamed warehouse keeps the code, as in `migrate racks`) and the product's team name (the
// team `migrate products` created the product in). The old stock column is not read: it moves all day and would send
// every row again. A var only so a test can point it at scratch tables.
var warehouseProductsQuery = san_table_mirroring.TrackedQuery{
	Name: "public.migrate_warehouse_products",
	Query: `select
	wp.id as old_warehouse_product_id,
	w.name as warehouse_name,
	t.team_code as warehouse_team_code,
	pt.name as product_team_name,
	p.ref_id as product_code
from warehouse_products wp
join warehouses w on w.id = wp.warehouse_id
join teams t on t.id = w.id
join products p on p.id = wp.product_id
join teams pt on pt.id = p.team_id
where
	p.deleted != true
	and exists (select 1 from variation_values vv where vv.product_id = p.id)`,
	IdentifierField: []string{"old_warehouse_product_id"},
}

// revampTeam and revampProduct are the new system's rows, read straight from the revamp database.
type revampTeam struct {
	ID       uint64
	Name     string
	TeamCode string
	Type     string
}

type revampProduct struct {
	ID     uint64
	TeamID uint64
}

type WarehouseProductMigrationAction cli.ActionFunc

func NewWarehouseProductMigrationAction(
	migrationDB *database.MigrationDatabase,
) WarehouseProductMigrationAction {
	db := migrationDB.Old()

	return func(ctx context.Context, c *cli.Command) error {
		return migrateWarehouseProducts(ctx, db, migrationDB.New())
	}
}

// migrateWarehouseProducts links each old warehouse product to its new warehouse, under the new product's team, by
// writing `warehouse_products` in the revamp database (inventory_mutations.WarehouseProductMutation).
func migrateWarehouseProducts(ctx context.Context, db *gorm.DB, revamp *gorm.DB) error {
	var teams []*revampTeam

	err := revamp.WithContext(ctx).
		Raw(`SELECT id, name, team_code, type FROM teams WHERE deleted = false`).
		Scan(&teams).
		Error
	if err != nil {
		return fmt.Errorf("reading the new teams: %w", err)
	}

	teamsByCode := map[string]*revampTeam{}
	teamsByName := map[string][]*revampTeam{}

	for _, team := range teams {
		teamsByCode[team.TeamCode] = team
		teamsByName[team.Name] = append(teamsByName[team.Name], team)
	}

	// The new products by code, each read once per run (a miss too).
	products := map[string]*revampProduct{}

	findProduct := func(code string) (*revampProduct, error) {
		product, read := products[code]
		if read {
			return product, nil
		}

		var rows []*revampProduct

		err := revamp.WithContext(ctx).
			Raw(`SELECT id, team_id FROM products WHERE product_code = ?`, code).
			Scan(&rows).
			Error
		if err != nil {
			return nil, fmt.Errorf("finding product %s: %w", code, err)
		}

		if len(rows) > 0 {
			product = rows[0]
		}

		products[code] = product

		return product, nil
	}

	mutation := inventory_mutations.NewWarehouseProductMutation(revamp.WithContext(ctx))
	query := warehouseProductsQuery

	return san_table_mirroring.TrackWithQuery(ctx, db, &query, func(ctx context.Context, change san_table_mirroring.Change[*WarehouseProduct]) error {
		// Removed in the old system: the new link stays, as every step keeps what it made.
		if change.Change == san_table_mirroring.ChangeTypeDeleted {
			slog.Info("warehouse product removed from the old system, the new link is kept", "key", change.Key)
			return change.Ack(db)
		}

		link := change.Data

		// Not acked in any of these: fixed in the old system or the new one, the next run takes it.
		warehouse := teamsByCode[link.WarehouseTeamCode]
		if warehouse == nil {
			slog.Warn("warehouse not in the new system yet: run `migrate teams` first", "warehouse", link.WarehouseName, "team", link.WarehouseTeamCode, "link", link.OldWarehouseProductID)
			return nil
		}

		if warehouse.Type != "warehouse" {
			slog.Warn("the warehouse's team is not a warehouse in the new system", "warehouse", link.WarehouseName, "team", link.WarehouseTeamCode, "type", warehouse.Type, "link", link.OldWarehouseProductID)
			return nil
		}

		team := teamsByName[link.ProductTeamName]
		if len(team) != 1 {
			slog.Warn("the product's team not in the new system, or its name held by several new teams", "team", link.ProductTeamName, "matches", len(team), "link", link.OldWarehouseProductID)
			return nil
		}

		part := strings.TrimSpace(link.ProductCode)
		if part == "" || team[0].TeamCode == "" {
			slog.Warn("no product code to find the new product by", "product_code", link.ProductCode, "team", link.ProductTeamName, "link", link.OldWarehouseProductID)
			return nil
		}

		// The code `migrate products` gave it: the team's code in front of the old one.
		code := team[0].TeamCode + "-" + part

		product, err := findProduct(code)
		if err != nil {
			return fmt.Errorf("warehouse product %d: %w", link.OldWarehouseProductID, err)
		}

		if product == nil {
			slog.Warn("product not in the new system yet: run `migrate products` first", "code", code, "link", link.OldWarehouseProductID)
			return nil
		}

		err = mutation.Link(warehouse.ID, product.TeamID, []uint64{product.ID})
		if err != nil {
			return fmt.Errorf("warehouse product %d (%s in %s): %w", link.OldWarehouseProductID, code, link.WarehouseTeamCode, err)
		}

		slog.Info("warehouse product linked", "warehouse", link.WarehouseName, "team", link.WarehouseTeamCode, "code", code, "link", link.OldWarehouseProductID)

		return change.Ack(db)
	})
}
