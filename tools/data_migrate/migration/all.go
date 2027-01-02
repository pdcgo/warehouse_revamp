package migration

import (
	"context"
	"fmt"
	"log/slog"

	"github.com/urfave/cli/v3"
)

// MigrateAllAction is `data_migrate migrate all`: users, then teams, then team roles, then products, then shops, then shop access, then racks, then warehouse products, then the rack stock, then the unpaid debts, each step the same as its own
// command. A step that fails stops the run, and the steps after it do not start.
type MigrateAllAction cli.ActionFunc

func NewMigrateAllAction(
	userMigration UserMigrationAction,
	teamMigration TeamMigrationAction,
	teamRoleMigration TeamRoleMigrationAction,
	productMigration ProductMigrationAction,
	shopMigration ShopMigrationAction,
	shopUserMigration ShopUserMigrationAction,
	rackMigration RackMigrationAction,
	warehouseProductMigration WarehouseProductMigrationAction,
	productPlacementMigration ProductPlacementMigrationAction,
	liabilityMigration LiabilityMigrationAction,
) MigrateAllAction {
	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		steps := []struct {
			name   string
			action cli.ActionFunc
		}{
			// The order matters: a team role needs its user and its team, a product its team, a warehouse product its
			// warehouse and its product, rack stock its team, product and rack, a debt its two teams.
			{"users", cli.ActionFunc(userMigration)},
			{"teams", cli.ActionFunc(teamMigration)},
			{"team-roles", cli.ActionFunc(teamRoleMigration)},
			{"products", cli.ActionFunc(productMigration)},
			{"shops", cli.ActionFunc(shopMigration)},
			{"shop-users", cli.ActionFunc(shopUserMigration)},
			{"racks", cli.ActionFunc(rackMigration)},
			{"warehouse-products", cli.ActionFunc(warehouseProductMigration)},
			{"product-placements", cli.ActionFunc(productPlacementMigration)},
			{"liabilities", cli.ActionFunc(liabilityMigration)},
		}

		for _, step := range steps {
			slog.Info("migrate all: start", "step", step.name)

			err := step.action(ctx, c)
			if err != nil {
				return fmt.Errorf("migrate all stopped at %s: %w", step.name, err)
			}

			slog.Info("migrate all: done", "step", step.name)
		}

		return nil
	}
}
