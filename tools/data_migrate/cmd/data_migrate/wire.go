//go:build wireinject
// +build wireinject

package main

import (
	"github.com/google/wire"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/migration"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/sideload"
	"github.com/urfave/cli/v3"
)

var databaseSet = wire.NewSet(
	config.NewConfig,
	database.NewMigrationDatabase,
	sideload.NewTeamSideload,
	sideload.NewProductCategorySideload,
)

var serviceSet = wire.NewSet(
	NewDefaultServiceClientOption,
	NewUserService,
	NewAuthService,
	NewTeamService,
	NewProductService,
	NewCategoryService,
	NewDocumentService,
	NewShopService,
	NewRackService,
	NewRestockService,
	NewOldAssetURL,
	NewRootAuth,
	NewRootLogin,
	NewDefaultPassword,
)

var actionSet = wire.NewSet(
	migration.NewUserMigrationAction,
	migration.NewTeamMigrationAction,
	migration.NewTeamRoleMigrationAction,
	migration.NewImageCopier,
	migration.NewProductMigrationAction,
	migration.NewShopMigrationAction,
	migration.NewShopUserMigrationAction,
	migration.NewRackMigrationAction,
	migration.NewWarehouseProductMigrationAction,
	migration.NewProductPlacementMigrationAction,
	migration.NewLiabilityMigrationAction,
	migration.NewMigrateAllAction,
	NewTrackListAction,
	NewTrackResetAction,
)

// The cleanup closes the sideloads' index files.
func InitializeDataMigrateApp() (DataMigrateApp, func(), error) {

	wire.Build(
		databaseSet,
		serviceSet,
		actionSet,
		NewDataMigrateApp,
	)

	return DataMigrateApp(&cli.Command{}), nil, nil
}
