package config

import (
	"context"
	"fmt"
	"os"
	"path/filepath"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_config"
)

type RevampDatabaseConfig struct {
	Host     string `yaml:"host"`
	Port     string `yaml:"port"`
	User     string `yaml:"user"`
	Password string `yaml:"password"`
	Database string `yaml:"database"`
}

func (c *RevampDatabaseConfig) String() string {
	return fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=disable",
		c.Host,
		c.Port,
		c.User,
		c.Password,
		c.Database,
	)
}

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

type UserService struct {
	Endpoint string `yaml:"endpoint"`
}

type TeamService struct {
	Endpoint string `yaml:"endpoint"`
}

type ProductService struct {
	Endpoint string `yaml:"endpoint"`
}

type CategoryService struct {
	Endpoint string `yaml:"endpoint"`
}

type RackService struct {
	Endpoint string `yaml:"endpoint"`
}

type RestockService struct {
	Endpoint string `yaml:"endpoint"`
}

type ShopService struct {
	Endpoint string `yaml:"endpoint"`
}

type DocumentService struct {
	Endpoint string `yaml:"endpoint"`
}

// OldAsset is where the old system serves an image by id (`<url>?id=<image id>`).
type OldAsset struct {
	URL string `yaml:"url"`
}

type SeedConfig struct {
	DefaultPassword string `yaml:"default_password"`
}

type RootCredential struct {
	Username string `yaml:"username"`
	Password string `yaml:"password"`
}

type Cache struct {
	SideloadDir string `yaml:"sideload_dir"`
}

func (c *Cache) SideloadFile(fname string) string {
	return filepath.Join(c.SideloadDir, fname)
}

func (c *Cache) CacheFile(fname string) string {
	return filepath.Join(c.SideloadDir, fname)
}

type Config struct {
	Database        Database             `yaml:"database"`
	RevampDatabase  RevampDatabaseConfig `yaml:"revamp_database"`
	UserService     UserService          `yaml:"user_service"`
	TeamService     TeamService          `yaml:"team_service"`
	ProductService  ProductService       `yaml:"product_service"`
	CategoryService CategoryService      `yaml:"category_service"`
	DocumentService DocumentService      `yaml:"document_service"`
	ShopService     ShopService          `yaml:"shop_service"`
	RackService     RackService          `yaml:"rack_service"`
	RestockService  RestockService       `yaml:"restock_service"`
	OldAsset        OldAsset             `yaml:"old_asset"`
	SeedConfig      SeedConfig           `yaml:"seed_config"`
	RootCredential  RootCredential       `yaml:"root_credential"`
	Cache           Cache                `yaml:"cache"`
}

func NewConfig() (*Config, error) {
	var cfg Config
	var err error

	ctx := context.Background()

	err = san_config.NewConfiguration(&cfg,
		san_config.NewGoogleSecretProvider(ctx, os.Getenv("GOOGLE_CLOUD_PROJECT"), "warehouse_config"),
		san_config.NewYamlSecretProvider("../../configs/data_migrate.yaml"),
	)

	return &cfg, err
}
