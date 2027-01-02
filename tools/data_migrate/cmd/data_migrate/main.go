// Command data_migrate moves the OLD system's data (warehouse_infra's users, teams, team roles, products, shops, shop access and racks) into
// warehouse_revamp through the new services' RPCs. It is not a database schema migration: those are each service's
// goose files, run with `tools/san migrate`. See readme.md.
package main

import (
	"context"
	"os"

	"github.com/urfave/cli/v3"

	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/migration"
)

type DataMigrateApp *cli.Command

func NewDataMigrateApp(
	rootLogin RootLogin,
	migrateAll migration.MigrateAllAction,
	userMigration migration.UserMigrationAction,
	teamMigration migration.TeamMigrationAction,
	teamRoleMigration migration.TeamRoleMigrationAction,
	productMigration migration.ProductMigrationAction,
	shopMigration migration.ShopMigrationAction,
	shopUserMigration migration.ShopUserMigrationAction,
	rackMigration migration.RackMigrationAction,
	warehouseProductMigration migration.WarehouseProductMigrationAction,
	productPlacementMigration migration.ProductPlacementMigrationAction,
	liabilityMigration migration.LiabilityMigrationAction,
	trackList TrackListAction,
	trackReset TrackResetAction,
) DataMigrateApp {
	command := &cli.Command{
		Name: "Migration Tool From Old System To New System",
		Commands: []*cli.Command{
			{
				Name:   "migrate",
				Usage:  "copy the old system's rows into the new system, as root",
				Before: cli.BeforeFunc(rootLogin),
				Commands: []*cli.Command{
					{
						Name:   "all",
						Usage:  "run users, teams, team-roles, products, shops, shop-users, racks, warehouse-products, product-placements and liabilities in that order; a failing step stops the rest",
						Action: cli.ActionFunc(migrateAll),
					},
					{
						Name:   "users",
						Usage:  "create each new or changed old user (public.users) through UserService",
						Action: cli.ActionFunc(userMigration),
					},
					{
						Name:   "teams",
						Usage:  "create each new or changed old team (public.teams) through TeamService",
						Action: cli.ActionFunc(teamMigration),
					},
					{
						Name:   "team-roles",
						Usage:  "give each old member their role in the new team, highest when they had several (run users and teams first)",
						Action: cli.ActionFunc(teamRoleMigration),
					},
					{
						Name:   "products",
						Usage:  "create each live old product (public.products) in its team, under its old category path (run teams first)",
						Action: cli.ActionFunc(productMigration),
					},
					{
						Name:   "shops",
						Usage:  "create each live old shop (public.marketplaces) in its team (run teams first)",
						Action: cli.ActionFunc(shopMigration),
					},
					{
						Name:   "shop-users",
						Usage:  "give each person their old shop access (public.user_marketplaces) (run shops and team-roles first)",
						Action: cli.ActionFunc(shopUserMigration),
					},
					{
						Name:   "racks",
						Usage:  "create each live old rack (public.racks) in its warehouse (run teams first)",
						Action: cli.ActionFunc(rackMigration),
					},
					{
						Name:   "warehouse-products",
						Usage:  "link each old warehouse's products (public.warehouse_products) to the new warehouse, under the product's team (run teams and products first)",
						Action: cli.ActionFunc(warehouseProductMigration),
					},
					{
						Name:   "product-placements",
						Usage:  "bring the stock on each old rack in as created batches, received onto the new racks — once, at the cutover (run teams, products and racks first)",
						Action: cli.ActionFunc(productPlacementMigration),
					},
					{
						Name:   "liabilities",
						Usage:  "keep each team pair's unpaid old invoices in step in Team Balance as system adjustments, posting only what changed (run teams first)",
						Action: cli.ActionFunc(liabilityMigration),
					},
				},
			},

			// about track
			{
				Name:  "track",
				Usage: "inspect or restart what the migration tracks in the old database",
				Commands: []*cli.Command{
					{
						Name:  "list",
						Usage: "list the tracked tables: acknowledged rows and the last acknowledgement",
						Flags: []cli.Flag{
							&cli.StringFlag{
								Name:  "schema",
								Value: "public",
								Usage: "the schema whose tracked tables are listed",
							},
						},
						Action: cli.ActionFunc(trackList),
					},
					{
						Name:      "reset",
						Usage:     "start one table's tracking over: the next run sends every row as new",
						ArgsUsage: "<table>",
						Action:    cli.ActionFunc(trackReset),
					},
				},
			},
		},
	}
	return command
}

func main() {
	var app *cli.Command
	var err error

	app, cleanup, err := InitializeDataMigrateApp()
	if err != nil {
		panic(err)
	}

	defer cleanup()

	err = app.Run(context.Background(), os.Args)
	if err != nil {
		panic(err)
	}

}
