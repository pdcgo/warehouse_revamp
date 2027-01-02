package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"
	"google.golang.org/protobuf/types/known/timestamppb"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/migration"
)

type rootOnlyAuth struct {
	userv1connect.UnimplementedAuthServiceHandler

	logins int
}

func (a *rootOnlyAuth) Login(
	_ context.Context,
	_ *connect.Request[userv1.LoginRequest],
) (*connect.Response[userv1.LoginResponse], error) {
	a.logins++

	return connect.NewResponse(&userv1.LoginResponse{
		Token:    "root-token",
		Identity: &role_basev1.Identity{ExpiredAt: timestamppb.New(time.Now().Add(time.Hour))},
	}), nil
}

// `migrate <x>` logs in as root in migrate's Before, and the Action gets the ctx carrying the token; `track`
// never logs in.
func TestMigrateActionsRunLoggedInAsRoot(t *testing.T) {
	auth := &rootOnlyAuth{}

	mux := http.NewServeMux()
	mux.Handle(userv1connect.NewAuthServiceHandler(auth))

	server := httptest.NewServer(mux)
	defer server.Close()

	rootauth := san_auth.NewAuthHelper(userv1connect.NewAuthServiceClient(server.Client(), server.URL), "root", "x")

	seen := map[string]string{}

	var (
		order   []string
		failing string
	)

	record := func(name string) cli.ActionFunc {
		return func(ctx context.Context, _ *cli.Command) error {
			seen[name] = san_auth.GetBearer(ctx)
			order = append(order, name)

			if name == failing {
				return errors.New("boom")
			}

			return nil
		}
	}

	users := migration.UserMigrationAction(record("users"))
	teams := migration.TeamMigrationAction(record("teams"))
	teamRoles := migration.TeamRoleMigrationAction(record("team-roles"))
	products := migration.ProductMigrationAction(record("products"))
	shops := migration.ShopMigrationAction(record("shops"))
	shopUsers := migration.ShopUserMigrationAction(record("shop-users"))
	racks := migration.RackMigrationAction(record("racks"))
	warehouseProducts := migration.WarehouseProductMigrationAction(record("warehouse-products"))
	productPlacements := migration.ProductPlacementMigrationAction(record("product-placements"))
	liabilities := migration.LiabilityMigrationAction(record("liabilities"))

	run := func(args ...string) error {
		t.Helper()

		order = nil

		app := (*cli.Command)(NewDataMigrateApp(
			NewRootLogin(rootauth),
			migration.NewMigrateAllAction(users, teams, teamRoles, products, shops, shopUsers, racks, warehouseProducts, productPlacements, liabilities),
			users,
			teams,
			teamRoles,
			products,
			shops,
			shopUsers,
			racks,
			warehouseProducts,
			productPlacements,
			liabilities,
			TrackListAction(record("track list")),
			TrackResetAction(record("track reset")),
		))

		return app.Run(context.Background(), append([]string{"data_migrate"}, args...))
	}

	for _, args := range [][]string{{"migrate", "users"}, {"migrate", "teams"}, {"migrate", "team-roles"}, {"migrate", "products"}, {"migrate", "shops"}, {"migrate", "shop-users"}, {"migrate", "racks"}, {"migrate", "warehouse-products"}, {"migrate", "product-placements"}, {"migrate", "liabilities"}, {"track", "list"}} {
		err := run(args...)
		if err != nil {
			t.Fatalf("%v: %v", args, err)
		}
	}

	for _, name := range []string{"users", "teams", "team-roles", "products", "shops", "shop-users", "racks", "warehouse-products", "product-placements", "liabilities"} {
		if seen[name] != "root-token" {
			t.Errorf("migrate %s ran with bearer %q, want root-token", name, seen[name])
		}
	}

	if got, ok := seen["track list"]; !ok || got != "" {
		t.Errorf("track list ran=%v with bearer %q, want it run with none", ok, got)
	}

	// migrate all: the three steps in order, logged in.
	clear(seen)

	err := run("migrate", "all")
	if err != nil {
		t.Fatalf("migrate all: %v", err)
	}

	if strings.Join(order, " ") != "users teams team-roles products shops shop-users racks warehouse-products product-placements liabilities" {
		t.Errorf("migrate all ran %v, want users teams team-roles products shops shop-users racks warehouse-products product-placements liabilities", order)
	}

	for _, name := range order {
		if seen[name] != "root-token" {
			t.Errorf("migrate all's %s ran with bearer %q, want root-token", name, seen[name])
		}
	}

	// A failing step stops the rest.
	failing = "teams"

	err = run("migrate", "all")
	if err == nil || !strings.Contains(err.Error(), "migrate all stopped at teams") {
		t.Errorf("migrate all with teams failing: err %v, want it stopped at teams", err)
	}

	if strings.Join(order, " ") != "users teams" {
		t.Errorf("migrate all with teams failing ran %v, want users teams", order)
	}

	if auth.logins != 1 {
		t.Errorf("logged in %d times over every migrate run, want 1 (the helper keeps the token)", auth.logins)
	}
}
