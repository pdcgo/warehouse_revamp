package migration

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

// newShops is the new system's teams and shops as TeamList and ShopCreate see them: a code an open shop of the team
// holds is refused the way selling_service refuses it.
type newShops struct {
	teamv1connect.UnimplementedTeamServiceHandler
	sellingv1connect.UnimplementedShopServiceHandler

	mu      sync.Mutex
	teams   map[uint64]*teamv1.TeamRowItem
	shops   map[string]*sellingv1.ShopCreateRequest // "<team id>/<code>" → what created it
	creates int
}

func (n *newShops) TeamList(
	_ context.Context,
	_ *connect.Request[teamv1.TeamListRequest],
) (*connect.Response[teamv1.TeamListResponse], error) {
	return connect.NewResponse(&teamv1.TeamListResponse{
		Items:    []*teamv1.TeamListResponseItem{{D: &teamv1.TeamListResponseItem_Team{Team: &teamv1.TeamRowMapItem{MapData: n.teams}}}},
		PageInfo: &commonv1.PageInfo{CurrentPage: 1, TotalPage: 1},
	}), nil
}

func (n *newShops) ShopCreate(
	_ context.Context,
	req *connect.Request[sellingv1.ShopCreateRequest],
) (*connect.Response[sellingv1.ShopCreateResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	n.creates++

	key := n.teams[req.Msg.GetTeamId()].GetTeamCode() + "/" + req.Msg.GetShopCode()
	if _, taken := n.shops[key]; taken {
		return nil, san_refusal.New(connect.CodeAlreadyExists, errors.New("shop code taken"),
			&sellingv1.SellingServiceError{Err: &sellingv1.SellingServiceError_ShopCodeTaken{ShopCodeTaken: &sellingv1.ShopCodeTakenError{}}})
	}

	n.shops[key] = req.Msg

	return connect.NewResponse(&sellingv1.ShopCreateResponse{}), nil
}

// Each live old shop becomes an open shop in the team of its name: its username the code (with its type behind it
// when the team holds the username on two marketplaces), its type the marketplace, its uri the link when it is one;
// a row the new system cannot take yet waits, an edit after the migration is not copied, and a second run sends
// nothing new.
func TestMigrateShops(t *testing.T) {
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
	exec(`INSERT INTO ` + schema + `.teams VALUES (1, 'S1', 'Toko Satu'), (2, 'S2', 'Toko Dua'), (3, 'X9', 'Not migrated')`)
	exec(`INSERT INTO ` + schema + `.marketplaces VALUES
		(10, 1, 'Heri Shop', 'herishop', 'shopee', 'shopee.co.id/herishop', false),
		(11, 1, 'Heri Shop Toped', 'herishop', 'tokopedia', 'https://tokopedia.com/herishop', null),
		(12, 1, 'COD Mengantar', 'heri_cod', 'mengantar', '', false),
		(13, 2, '', 'budistore', 'lazada', 'not a link at all', false),
		(14, 2, 'Tutup', 'tutup', 'shopee', '', true),
		(15, 3, 'Tim Lain', 'lain', 'shopee', '', false),
		(16, 2, 'Aneh', 'aneh', 'bukalapak', '', false),
		(17, 2, 'Sudah Ada', 'sudahada', 'tiktok', '', false)`)

	query := shopsQuery
	shopsQuery.Name = schema + ".migrate_shops"
	shopsQuery.Query = strings.NewReplacer(" marketplaces ", " "+schema+".marketplaces ", " teams ", " "+schema+".teams ").Replace(query.Query)
	t.Cleanup(func() { shopsQuery = query })

	shops := &newShops{
		teams: map[uint64]*teamv1.TeamRowItem{
			1:  {Id: 1, Name: "Root", TeamCode: "ROOT"},
			20: {Id: 20, Name: "Toko Satu", TeamCode: "S1"},
			21: {Id: 21, Name: "Toko Dua", TeamCode: "S2"},
		},
		// Sudah Ada was made by an earlier run.
		shops: map[string]*sellingv1.ShopCreateRequest{"S2/sudahada": {Name: "Sudah Ada"}},
	}

	mux := http.NewServeMux()
	mux.Handle(teamv1connect.NewTeamServiceHandler(shops))
	mux.Handle(sellingv1connect.NewShopServiceHandler(shops))

	server := httptest.NewServer(mux)
	defer server.Close()

	migrate := NewShopMigrationAction(&database.MigrationDatabase{OldDB: db},
		sellingv1connect.NewShopServiceClient(server.Client(), server.URL),
		teamv1connect.NewTeamServiceClient(server.Client(), server.URL))

	err := migrate(context.Background(), &cli.Command{})
	if err != nil {
		t.Fatalf("first run: %v", err)
	}

	wants := map[string]*sellingv1.ShopCreateRequest{
		// herishop is on Shopee and Tokopedia in Toko Satu: each code carries its type.
		"S1/herishop-shopee":    {TeamId: 20, Name: "Heri Shop", Marketplace: marketplacev1.Marketplace_MARKETPLACE_SHOPEE, Url: "https://shopee.co.id/herishop"},
		"S1/herishop-tokopedia": {TeamId: 20, Name: "Heri Shop Toped", Marketplace: marketplacev1.Marketplace_MARKETPLACE_TOKOPEDIA, Url: "https://tokopedia.com/herishop"},
		"S1/heri_cod":           {TeamId: 20, Name: "COD Mengantar", Marketplace: marketplacev1.Marketplace_MARKETPLACE_OTHER, Description: "mengantar"},
		// No name: the code. Not a link: left out.
		"S2/budistore": {TeamId: 21, Name: "budistore", Marketplace: marketplacev1.Marketplace_MARKETPLACE_LAZADA},
	}

	for key, want := range wants {
		got := shops.shops[key]
		if got == nil {
			t.Errorf("%s not created", key)
			continue
		}

		if got.GetTeamId() != want.GetTeamId() || got.GetName() != want.GetName() || got.GetMarketplace() != want.GetMarketplace() ||
			got.GetUrl() != want.GetUrl() || got.GetDescription() != want.GetDescription() {
			t.Errorf("%s: %v, want %v", key, got, want)
		}
	}

	// Tutup is deleted, Tim Lain's team not migrated, bukalapak no old type the migration knows.
	if len(shops.shops) != 5 {
		t.Errorf("%d shops in the new system, want 5 (4 created, 1 there before)", len(shops.shops))
	}

	acked := func() int64 {
		t.Helper()

		var n int64

		err := db.Raw(`SELECT count(*) FROM ` + schema + `_track.migrate_shops_view_track`).Scan(&n).Error
		if err != nil {
			t.Fatal(err)
		}

		return n
	}

	// 7 rows in the query: 4 created and Sudah Ada (taken) acked; Tim Lain and Aneh wait.
	if n := acked(); n != 5 {
		t.Errorf("%d rows acknowledged, want 5", n)
	}

	// An edit after the migration: acked, nothing created.
	exec(`UPDATE ` + schema + `.marketplaces SET mp_name = 'Heri Shop Baru' WHERE id = 10`)

	creates := shops.creates

	err = migrate(context.Background(), &cli.Command{})
	if err != nil {
		t.Fatalf("second run: %v", err)
	}

	if shops.creates != creates {
		t.Errorf("second run created %d more, want none", shops.creates-creates)
	}

	if n := acked(); n != 5 {
		t.Errorf("%d rows acknowledged after the edit, want still 5", n)
	}
}

func TestShopLink(t *testing.T) {
	for uri, want := range map[string]struct {
		link string
		ok   bool
	}{
		"":                                    {"", true},
		"  https://shopee.co.id/a  ":          {"https://shopee.co.id/a", true},
		"shopee.co.id/a":                      {"https://shopee.co.id/a", true},
		"http://toko.test":                    {"http://toko.test", true},
		"ftp://toko.test":                     {"", false},
		"not a link at all":                   {"", false},
		"https://" + strings.Repeat("a", 500): {"", false},
	} {
		link, ok := shopLink(uri)
		if link != want.link || ok != want.ok {
			t.Errorf("shopLink(%.40q) = %q, %v; want %q, %v", uri, link, ok, want.link, want.ok)
		}
	}
}
