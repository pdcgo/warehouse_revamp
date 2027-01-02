package migration

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

// newShopAccess is the new system as `migrate shop-users` sees it: teams, each team's open shops, people and who is
// a member of which team, and ShopUserAdd refusing someone outside the shop's team.
type newShopAccess struct {
	teamv1connect.UnimplementedTeamServiceHandler
	sellingv1connect.UnimplementedShopServiceHandler
	userv1connect.UnimplementedUserServiceHandler

	mu      sync.Mutex
	teams   map[uint64]*teamv1.TeamRowItem
	shops   map[uint64][]*sellingv1.Shop // team → its open shops
	users   map[uint64]string            // id → username
	members map[uint64]map[uint64]bool   // team → members
	grants  []string                     // "<username>@<shop code>"
	adds    int
}

func (n *newShopAccess) TeamList(
	_ context.Context,
	_ *connect.Request[teamv1.TeamListRequest],
) (*connect.Response[teamv1.TeamListResponse], error) {
	return connect.NewResponse(&teamv1.TeamListResponse{
		Items:    []*teamv1.TeamListResponseItem{{D: &teamv1.TeamListResponseItem_Team{Team: &teamv1.TeamRowMapItem{MapData: n.teams}}}},
		PageInfo: &commonv1.PageInfo{CurrentPage: 1, TotalPage: 1},
	}), nil
}

func (n *newShopAccess) ShopList(
	_ context.Context,
	req *connect.Request[sellingv1.ShopListRequest],
) (*connect.Response[sellingv1.ShopListResponse], error) {
	if req.Msg.GetFilter().GetStatus() != sellingv1.ShopListStatus_SHOP_LIST_STATUS_OPEN {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("want the open shops"))
	}

	rows := map[uint64]*sellingv1.Shop{}
	for _, shop := range n.shops[req.Msg.GetTeamId()] {
		rows[shop.GetId()] = shop
	}

	return connect.NewResponse(&sellingv1.ShopListResponse{
		Items:    []*sellingv1.ShopListResponseItem{{D: &sellingv1.ShopListResponseItem_Shop{Shop: &sellingv1.ShopRowMapItem{MapData: rows}}}},
		PageInfo: &commonv1.PageInfo{CurrentPage: 1, TotalPage: 1},
	}), nil
}

func (n *newShopAccess) SearchUser(
	_ context.Context,
	req *connect.Request[userv1.SearchUserRequest],
) (*connect.Response[userv1.SearchUserResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	res := &userv1.SearchUserResponse{RolesInTeam: map[uint64]role_basev1.Role{}}

	for id, username := range n.users {
		if strings.Contains(username, req.Msg.GetQ()) {
			res.Users = append(res.Users, &userv1.PublicUser{Id: id, Username: username})

			if n.members[req.Msg.GetTeamId()][id] {
				res.RolesInTeam[id] = role_basev1.Role_ROLE_SELLING_CS
			}
		}
	}

	return connect.NewResponse(res), nil
}

func (n *newShopAccess) ShopUserAdd(
	_ context.Context,
	req *connect.Request[sellingv1.ShopUserAddRequest],
) (*connect.Response[sellingv1.ShopUserAddResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	n.adds++

	if !n.members[req.Msg.GetTeamId()][req.Msg.GetUserId()] {
		return nil, san_refusal.New(connect.CodeFailedPrecondition, errors.New("not a member"),
			&sellingv1.SellingServiceError{Err: &sellingv1.SellingServiceError_GrantNotMember{GrantNotMember: &sellingv1.GrantNotMemberError{UserId: req.Msg.GetUserId()}}})
	}

	for _, shop := range n.shops[req.Msg.GetTeamId()] {
		if shop.GetId() == req.Msg.GetShopId() {
			n.grants = append(n.grants, n.users[req.Msg.GetUserId()]+"@"+shop.GetShopCode())
		}
	}

	return connect.NewResponse(&sellingv1.ShopUserAddResponse{}), nil
}

// Each person's old shop access becomes a grant on the new shop with the code `migrate shops` gave it — one username
// on two marketplaces finds each shop by its type — once they are a member of the shop's team; a row the new system
// cannot take yet waits and is taken by a later run once it can.
func TestMigrateShopUsers(t *testing.T) {
	db := san_testdb.Pool(t)

	buf := make([]byte, 5)
	_, _ = rand.Read(buf)
	schema := "dmt_" + hex.EncodeToString(buf)

	t.Cleanup(func() {
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE`)
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + `_track CASCADE`)
	})

	exec := func(sql string) {
		t.Helper()

		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	exec(`CREATE SCHEMA ` + schema)
	exec(`CREATE TABLE ` + schema + `.teams (id bigint PRIMARY KEY, team_code text, name text)`)
	exec(`CREATE TABLE ` + schema + `.marketplaces (id bigint PRIMARY KEY, team_id bigint, mp_name text, mp_username text,
		mp_type text, uri text, deleted boolean)`)
	exec(`CREATE TABLE ` + schema + `.users (id bigint PRIMARY KEY, username text)`)
	exec(`CREATE TABLE ` + schema + `.user_marketplaces (id bigint PRIMARY KEY, user_id bigint, marketplace_id bigint)`)
	exec(`INSERT INTO ` + schema + `.teams VALUES (1, 'S1', 'Toko Satu'), (2, 'S2', 'Toko Dua'), (3, 'X9', 'Not migrated')`)
	exec(`INSERT INTO ` + schema + `.marketplaces VALUES
		(10, 1, 'Heri Shop', 'herishop', 'shopee', '', false),
		(11, 1, 'Heri Toped', 'herishop', 'tokopedia', '', false),
		(12, 2, 'Budi', 'budistore', 'lazada', '', false),
		(13, 2, 'Tutup', 'tutup', 'shopee', '', true),
		(14, 3, 'Lain', 'lain', 'shopee', '', false),
		(15, 2, 'Belum', 'belum', 'shopee', '', false)`)
	exec(`INSERT INTO ` + schema + `.users VALUES (1, 'Ani'), (2, 'budi'), (3, 'cici'), (4, 'Siti'), (5, 'siti'), (6, 'dodi')`)
	exec(`INSERT INTO ` + schema + `.user_marketplaces VALUES
		(1, 1, 10), (2, 1, 11), (3, 2, 12), (4, 3, 12), (5, 4, 12), (6, 1, 13), (7, 1, 14), (8, 6, 15)`)

	replacer := strings.NewReplacer(" marketplaces ", " "+schema+".marketplaces ", " teams ", " "+schema+".teams ",
		" user_marketplaces ", " "+schema+".user_marketplaces ", " users ", " "+schema+".users ")

	shopsQ, userShopsQ := shopsQuery, userShopsQuery
	shopsQuery.Query = replacer.Replace(shopsQ.Query)
	userShopsQuery.Name = schema + ".migrate_shop_users"
	userShopsQuery.Query = replacer.Replace(userShopsQ.Query)
	usersTable = schema + ".users"

	t.Cleanup(func() {
		shopsQuery, userShopsQuery = shopsQ, userShopsQ
		usersTable = "public.users"
	})

	access := &newShopAccess{
		teams: map[uint64]*teamv1.TeamRowItem{
			20: {Id: 20, Name: "Toko Satu", TeamCode: "S1"},
			21: {Id: 21, Name: "Toko Dua", TeamCode: "S2"},
		},
		// What `migrate shops` made; Belum is not made yet.
		shops: map[uint64][]*sellingv1.Shop{
			20: {{Id: 100, ShopCode: "herishop-shopee"}, {Id: 101, ShopCode: "herishop-tokopedia"}},
			21: {{Id: 102, ShopCode: "budistore"}},
		},
		users:   map[uint64]string{30: "ani", 31: "budi", 32: "cici", 33: "siti", 34: "dodi"},
		members: map[uint64]map[uint64]bool{20: {30: true}, 21: {31: true, 33: true, 34: true}},
	}

	mux := http.NewServeMux()
	mux.Handle(teamv1connect.NewTeamServiceHandler(access))
	mux.Handle(sellingv1connect.NewShopServiceHandler(access))
	mux.Handle(userv1connect.NewUserServiceHandler(access))

	server := httptest.NewServer(mux)
	defer server.Close()

	migrate := NewShopUserMigrationAction(&database.MigrationDatabase{OldDB: db},
		sellingv1connect.NewShopServiceClient(server.Client(), server.URL),
		teamv1connect.NewTeamServiceClient(server.Client(), server.URL),
		userv1connect.NewUserServiceClient(server.Client(), server.URL))

	run := func() {
		t.Helper()

		err := migrate(context.Background(), &cli.Command{})
		if err != nil {
			t.Fatalf("run: %v", err)
		}
	}

	acked := func() int64 {
		t.Helper()

		var n int64

		err := db.Raw(`SELECT count(*) FROM ` + schema + `_track.migrate_shop_users_view_track`).Scan(&n).Error
		if err != nil {
			t.Fatal(err)
		}

		return n
	}

	run()

	got := slices.Sorted(slices.Values(access.grants))
	if strings.Join(got, " ") != "ani@herishop-shopee ani@herishop-tokopedia budi@budistore" {
		t.Errorf("granted %v, want ani on both herishop shops and budi on budistore", got)
	}

	// 7 rows: 3 granted; cici not a member of Toko Dua, Siti set aside (Siti and siti both become siti), Ani's shop in a
	// team not migrated and dodi's shop not made yet wait. Ani's access to the deleted shop is not a row.
	if n := acked(); n != 3 {
		t.Errorf("%d rows acknowledged, want 3", n)
	}

	// Only the 3 grants were asked for: every waiting row stopped before ShopUserAdd.
	if access.adds != 3 {
		t.Errorf("ShopUserAdd called %d times, want 3", access.adds)
	}

	// cici joins Toko Dua: the next run grants her, and nothing else changes.
	access.members[21][32] = true

	run()

	if n := acked(); n != 4 || access.adds != 4 || access.grants[len(access.grants)-1] != "cici@budistore" {
		t.Errorf("after cici joined: %d acknowledged, %d adds, last grant %q; want 4, 4, cici@budistore", n, access.adds, access.grants[len(access.grants)-1])
	}
}
