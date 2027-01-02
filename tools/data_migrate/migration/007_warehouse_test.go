package migration

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

// newRacks is the new system's teams and racks as TeamList and RackCreate see them: a code is saved trimmed and
// lowercase, and one an active rack of the warehouse holds is refused the way inventory_service refuses it.
type newRacks struct {
	teamv1connect.UnimplementedTeamServiceHandler
	inventoryv1connect.UnimplementedRackServiceHandler

	mu      sync.Mutex
	teams   map[uint64]*teamv1.TeamRowItem
	racks   map[string]*inventoryv1.RackCreateRequest // "<team id>/<code>" → what created it
	creates int
}

func (n *newRacks) TeamList(
	_ context.Context,
	_ *connect.Request[teamv1.TeamListRequest],
) (*connect.Response[teamv1.TeamListResponse], error) {
	return connect.NewResponse(&teamv1.TeamListResponse{
		Items:    []*teamv1.TeamListResponseItem{{D: &teamv1.TeamListResponseItem_Team{Team: &teamv1.TeamRowMapItem{MapData: n.teams}}}},
		PageInfo: &commonv1.PageInfo{CurrentPage: 1, TotalPage: 1},
	}), nil
}

func (n *newRacks) RackCreate(
	_ context.Context,
	req *connect.Request[inventoryv1.RackCreateRequest],
) (*connect.Response[inventoryv1.RackCreateResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	n.creates++

	key := fmt.Sprintf("%d/%s", req.Msg.GetTeamId(), strings.ToLower(strings.TrimSpace(req.Msg.GetCode())))
	if _, taken := n.racks[key]; taken {
		return nil, san_refusal.New(connect.CodeAlreadyExists, errors.New("rack code taken"),
			&inventoryv1.InventoryServiceError{Err: &inventoryv1.InventoryServiceError_RackCodeTaken{RackCodeTaken: &inventoryv1.RackCodeTakenError{}}})
	}

	n.racks[key] = req.Msg

	return connect.NewResponse(&inventoryv1.RackCreateResponse{}), nil
}

// Each live old rack becomes a rack of the new warehouse with its team's code — found even after the old warehouse
// was renamed — its name lowercase as the code; one name on several old racks is one rack, a row the new system
// cannot take yet waits, and a rename after the migration is not copied.
func TestMigrateRacks(t *testing.T) {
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

	// 41 characters: its first 32 are the code. The twins are 37, the same first 32: neither gets it.
	long := "Rak Sangat Panjang Sekali Di Ujung Gudang"
	twin := "Rak Kembar Panjang Sekali Di Lorong "

	exec(`CREATE SCHEMA ` + schema)
	exec(`CREATE TABLE ` + schema + `.teams (id bigint PRIMARY KEY, team_code text, name text)`)
	exec(`CREATE TABLE ` + schema + `.warehouses (id bigint PRIMARY KEY, name text)`)
	exec(`CREATE TABLE ` + schema + `.racks (id bigint PRIMARY KEY, warehouse_id bigint, name text, is_system boolean, deleted boolean)`)
	exec(`INSERT INTO ` + schema + `.teams VALUES (1, 'WH1', 'Gudang Satu'), (2, 'WH2', 'Gudang Dua'), (3, 'WH3', 'Gudang Tiga')`)
	// Gudang Satu was renamed: the warehouse only, not its team.
	exec(`INSERT INTO ` + schema + `.warehouses VALUES (1, 'Gudang Satu Baru'), (2, 'Gudang Dua'), (3, 'Gudang Tiga')`)
	exec(`INSERT INTO ` + schema + `.racks VALUES
		(10, 1, 'A-01', false, false),
		(11, 1, ' B-02 ', false, false),
		(12, 1, 'a-01', false, false),
		(13, 1, 'system', true, false),
		(14, 1, 'Dihapus', false, true),
		(15, 1, '', false, false),
		(16, 1, '` + twin + `A', false, false),
		(17, 1, '` + twin + `B', false, false),
		(18, 1, '` + long + `', false, false),
		(19, 2, 'A-01', false, false),
		(20, 3, 'C-03', false, false)`)

	query := warehouseRacksQuery
	warehouseRacksQuery.Name = schema + ".migrate_racks"
	warehouseRacksQuery.Query = strings.NewReplacer(" racks ", " "+schema+".racks ", " warehouses ", " "+schema+".warehouses ",
		" teams ", " "+schema+".teams ").Replace(query.Query)
	t.Cleanup(func() { warehouseRacksQuery = query })

	racks := &newRacks{
		teams: map[uint64]*teamv1.TeamRowItem{
			1:  {Id: 1, Name: "Root", TeamCode: "ROOT", Type: teamv1.TeamType_TEAM_TYPE_ADMIN},
			40: {Id: 40, Name: "Gudang Satu", TeamCode: "WH1", Type: teamv1.TeamType_TEAM_TYPE_WAREHOUSE},
			// WH2 not migrated yet; WH3's code held by a team that is no warehouse.
			42: {Id: 42, Name: "Toko", TeamCode: "WH3", Type: teamv1.TeamType_TEAM_TYPE_SELLING},
		},
		racks: map[string]*inventoryv1.RackCreateRequest{},
	}

	mux := http.NewServeMux()
	mux.Handle(teamv1connect.NewTeamServiceHandler(racks))
	mux.Handle(inventoryv1connect.NewRackServiceHandler(racks))

	server := httptest.NewServer(mux)
	defer server.Close()

	migrate := NewRackMigrationAction(&database.MigrationDatabase{OldDB: db},
		inventoryv1connect.NewRackServiceClient(server.Client(), server.URL),
		teamv1connect.NewTeamServiceClient(server.Client(), server.URL))

	err := migrate(context.Background(), &cli.Command{})
	if err != nil {
		t.Fatalf("first run: %v", err)
	}

	wants := map[string]string{
		"40/a-01":   "A-01",
		"40/b-02":   "B-02",
		"40/system": "system",
		// Cut to 32 for the code, the whole name kept.
		"40/" + strings.ToLower(long[:32]): long,
	}

	for key, name := range wants {
		got := racks.racks[key]
		if got == nil {
			t.Errorf("%s not created", key)
			continue
		}

		if got.GetName() != name {
			t.Errorf("%s named %q, want %q", key, got.GetName(), name)
		}
	}

	if len(racks.racks) != len(wants) {
		t.Errorf("%d racks in the new system, want %d", len(racks.racks), len(wants))
	}

	acked := func() int64 {
		t.Helper()

		var n int64

		err := db.Raw(`SELECT count(*) FROM ` + schema + `_track.migrate_racks_view_track`).Scan(&n).Error
		if err != nil {
			t.Fatal(err)
		}

		return n
	}

	// 10 rows (the deleted rack is not one): 4 created and a-01 (the name of A-01) acked; the nameless one, the twins,
	// Gudang Dua's (not migrated) and Gudang Tiga's (its code a selling team's) wait.
	if n := acked(); n != 5 {
		t.Errorf("%d rows acknowledged, want 5", n)
	}

	// A rename after the migration: acked, nothing created.
	exec(`UPDATE ` + schema + `.racks SET name = 'A-01-Baru' WHERE id = 10`)

	creates := racks.creates

	err = migrate(context.Background(), &cli.Command{})
	if err != nil {
		t.Fatalf("second run: %v", err)
	}

	if racks.creates != creates {
		t.Errorf("second run created %d more, want none", racks.creates-creates)
	}

	if n := acked(); n != 5 {
		t.Errorf("%d rows acknowledged after the rename, want still 5", n)
	}
}

// Two different old names cut to one code collide; one name on several racks, in any case, does not.
func TestCutCollisions(t *testing.T) {
	twin := strings.Repeat("x", 32)

	collisions := cutCollisions([]*WarehouseRack{
		{TeamCode: "WH1", RackName: twin + "A"},
		{TeamCode: "WH1", RackName: twin + "B"},
		{TeamCode: "WH2", RackName: twin + "A"},
		{TeamCode: "WH1", RackName: "A-01"},
		{TeamCode: "WH1", RackName: " a-01"},
	})

	if !collisions[rackCodeKey{"WH1", twin}] || collisions[rackCodeKey{"WH2", twin}] || collisions[rackCodeKey{"WH1", "a-01"}] || len(collisions) != 1 {
		t.Errorf("collisions %v, want only WH1's cut twins", collisions)
	}
}
