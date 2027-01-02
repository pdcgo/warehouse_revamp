//go:build wireinject
// +build wireinject

package main

import (
	"github.com/google/wire"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/urfave/cli/v3"
)

var actionSet = wire.NewSet(
	NewDefaultAction,
)

// InitializePipelineApp builds the pipeline command; run `wire gen .` in this folder after any provider change. The
// cleanup closes what the providers opened (none yet; a sideload or a database added later returns its own).
func InitializePipelineApp() (PipelineApp, func(), error) {

	wire.Build(
		config.NewConfig,
		database.NewMigrationDatabase,
		NewMigratorContext,
		actionSet,
		NewPipelineApp,
	)

	return PipelineApp(&cli.Command{}), nil, nil
}
