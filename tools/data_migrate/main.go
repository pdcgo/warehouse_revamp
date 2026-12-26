package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"

	_ "github.com/GoogleCloudPlatform/cloudsql-proxy/proxy/dialers/postgres"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_config"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/urfave/cli/v3"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

type Database struct {
	Name     string `yaml:"name"`
	User     string `yaml:"user"`
	Password string `yaml:"password"`
	Instance string `yaml:"instance"`
}

func (d *Database) ToDsn(appname string) string {
	return fmt.Sprintf(
		"user=%s password=%s dbname=%s host=%s application_name=%s sslmode=disable",
		d.User,
		d.Password,
		d.Name,
		d.Instance,
		appname,
	)
}

type Config struct {
	Database Database `yaml:"database"`
}

func NewConfig() (*Config, error) {
	var cfg Config
	var err error

	ctx := context.Background()

	err = san_config.NewConfiguration(&cfg,
		san_config.NewGoogleSecretProvider(ctx, os.Getenv("GOOGLE_CLOUD_PROJECT"), "warehouse_config"),
	)

	return &cfg, err
}

func NewDatabase(cfg *Config) (*gorm.DB, error) {
	return gorm.Open(postgres.New(postgres.Config{
		DriverName: "cloudsqlpostgres",
		DSN:        cfg.Database.ToDsn("warehouse-revamp"),
	}), &gorm.Config{
		TranslateError: true,
	})
}

type DataMigrateApp *cli.Command

func NewDataMigrateApp(
	defaultAction DefaultAction,
) DataMigrateApp {
	command := &cli.Command{
		Name:   "Migration Tool From Old System To New System",
		Action: cli.ActionFunc(defaultAction),
	}
	return command
}

type DefaultAction cli.ActionFunc

func NewDefaultAction(
	db *gorm.DB,
) DefaultAction {
	return func(ctx context.Context, c *cli.Command) error {

		err := san_table_mirroring.TrackTable(ctx, db, "public.users", func(ctx context.Context, change san_table_mirroring.Change[*User]) error {

			slog.Info(change.Data.Name)
			return change.Ack(db)
		})
		return err
	}
}

func main() {
	var app *cli.Command
	var err error

	app, err = InitializeDataMigrateApp()
	if err != nil {
		panic(err)
	}

	err = app.Run(context.Background(), os.Args)
	if err != nil {
		panic(err)
	}

}
