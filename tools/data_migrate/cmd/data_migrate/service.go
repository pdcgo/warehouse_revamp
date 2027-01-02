package main

import (
	"context"
	"log/slog"
	"net/http"

	"connectrpc.com/connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1/categoryv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1/documentv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/migration"
	"github.com/urfave/cli/v3"
)

type DefaultServiceClientOption connect.Option

func NewDefaultServiceClientOption() DefaultServiceClientOption {
	opts := connect.WithInterceptors(san_auth.ForwardBearer())
	return opts
}

// NewRootAuth is the root account every migration logs in as (root_credential).
func NewRootAuth(cfg *config.Config, authServiceClient userv1connect.AuthServiceClient) *san_auth.AuthHelper {
	return san_auth.NewAuthHelper(authServiceClient, cfg.RootCredential.Username, cfg.RootCredential.Password)
}

// RootLogin is `migrate`'s Before: it logs in as root once, and every migrate subcommand's Action gets the ctx
// carrying the token.
type RootLogin cli.BeforeFunc

func NewRootLogin(rootauth *san_auth.AuthHelper) RootLogin {
	return func(ctx context.Context, c *cli.Command) (context.Context, error) {
		slog.Info("initiating root credential")
		return rootauth.WithCredentials(ctx)
	}
}

func NewDefaultPassword(cfg *config.Config) migration.DefaultPassword {
	return migration.DefaultPassword(cfg.SeedConfig.DefaultPassword)
}

func NewUserService(cfg *config.Config, opts DefaultServiceClientOption) userv1connect.UserServiceClient {
	return userv1connect.NewUserServiceClient(http.DefaultClient, cfg.UserService.Endpoint, opts)
}

func NewAuthService(cfg *config.Config, opts DefaultServiceClientOption) userv1connect.AuthServiceClient {
	return userv1connect.NewAuthServiceClient(http.DefaultClient, cfg.UserService.Endpoint, opts)
}

func NewTeamService(cfg *config.Config, opts DefaultServiceClientOption) teamv1connect.TeamServiceClient {
	return teamv1connect.NewTeamServiceClient(http.DefaultClient, cfg.TeamService.Endpoint, opts)
}

func NewProductService(cfg *config.Config, opts DefaultServiceClientOption) productv1connect.ProductServiceClient {
	return productv1connect.NewProductServiceClient(http.DefaultClient, cfg.ProductService.Endpoint, opts)
}

func NewCategoryService(cfg *config.Config, opts DefaultServiceClientOption) categoryv1connect.CategoryServiceClient {
	return categoryv1connect.NewCategoryServiceClient(http.DefaultClient, cfg.CategoryService.Endpoint, opts)
}

func NewDocumentService(cfg *config.Config, opts DefaultServiceClientOption) documentv1connect.DocumentServiceClient {
	return documentv1connect.NewDocumentServiceClient(http.DefaultClient, cfg.DocumentService.Endpoint, opts)
}

func NewRackService(cfg *config.Config, opts DefaultServiceClientOption) inventoryv1connect.RackServiceClient {
	return inventoryv1connect.NewRackServiceClient(http.DefaultClient, cfg.RackService.Endpoint, opts)
}

func NewRestockService(cfg *config.Config, opts DefaultServiceClientOption) inventoryv1connect.RestockRequestServiceClient {
	return inventoryv1connect.NewRestockRequestServiceClient(http.DefaultClient, cfg.RestockService.Endpoint, opts)
}

func NewShopService(cfg *config.Config, opts DefaultServiceClientOption) sellingv1connect.ShopServiceClient {
	return sellingv1connect.NewShopServiceClient(http.DefaultClient, cfg.ShopService.Endpoint, opts)
}

func NewOldAssetURL(cfg *config.Config) migration.OldAssetURL {
	return migration.OldAssetURL(cfg.OldAsset.URL)
}
