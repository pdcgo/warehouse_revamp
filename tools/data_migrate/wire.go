//go:build wireinject
// +build wireinject

package main

import (
	"github.com/google/wire"
	"github.com/urfave/cli/v3"
)

func InitializeDataMigrateApp() (DataMigrateApp, error) {
	wire.Build(
		NewConfig,
		NewDatabase,
		NewDefaultAction,
		NewDataMigrateApp,
	)

	return DataMigrateApp(&cli.Command{}), nil
}
