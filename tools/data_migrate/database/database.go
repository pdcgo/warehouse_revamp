package database

import (
	_ "github.com/GoogleCloudPlatform/cloudsql-proxy/proxy/dialers/postgres"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
)

// MigrationDatabase is the old system's database and the new one. The fields are exported so a test can wrap its own
// test database (`&database.MigrationDatabase{OldDB: db}`); the tool itself gets it from NewMigrationDatabase.
type MigrationDatabase struct {
	OldDB *gorm.DB
	NewDB *gorm.DB
}

func (m *MigrationDatabase) Old() *gorm.DB {
	return m.OldDB
}

func (m *MigrationDatabase) New() *gorm.DB {
	return m.NewDB
}

func NewMigrationDatabase(cfg *config.Config) (*MigrationDatabase, error) {

	old, err := gorm.Open(postgres.New(postgres.Config{
		DriverName: "cloudsqlpostgres",
		DSN:        cfg.Database.ToDsn("warehouse-revamp"),
	}), &gorm.Config{
		TranslateError: true,
	})

	if err != nil {
		return nil, err
	}

	newdb, err := gorm.Open(postgres.Open(cfg.RevampDatabase.String()), &gorm.Config{
		TranslateError: true,
		Logger:         logger.Default.LogMode(logger.Warn),
	})

	if err != nil {
		return nil, err
	}

	return &MigrationDatabase{
		OldDB: old,
		NewDB: newdb,
	}, err
}
