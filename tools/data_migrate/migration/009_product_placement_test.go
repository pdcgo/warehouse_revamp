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
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// newRestocks is the new system's RestockRequestService as the step calls it: a create answers the restock with an id
// per line, an accept can be made to fail, a cancel is recorded.
type newRestocks struct {
	inventoryv1connect.UnimplementedRestockRequestServiceHandler

	mu         sync.Mutex
	created    uint64
	creates    []*inventoryv1.RestockRequestCreateRequest
	accepts    []*inventoryv1.RestockRequestAcceptRequest
	cancels    []*inventoryv1.RestockRequestCancelRequest
	failAccept bool
}

func (n *newRestocks) RestockRequestCreate(
	_ context.Context,
	req *connect.Request[inventoryv1.RestockRequestCreateRequest],
) (*connect.Response[inventoryv1.RestockRequestCreateResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	n.created++
	n.creates = append(n.creates, req.Msg)

	id := 500 + n.created
	items := make([]*inventoryv1.RestockRequestItem, 0, len(req.Msg.GetItems()))

	for i, item := range req.Msg.GetItems() {
		items = append(items, &inventoryv1.RestockRequestItem{Id: id*100 + uint64(i) + 1, ProductId: item.GetProductId()})
	}

	return connect.NewResponse(&inventoryv1.RestockRequestCreateResponse{Request: &inventoryv1.RestockRequest{Id: id, Items: items}}), nil
}

func (n *newRestocks) RestockRequestAccept(
	_ context.Context,
	req *connect.Request[inventoryv1.RestockRequestAcceptRequest],
) (*connect.Response[inventoryv1.RestockRequestAcceptResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	if n.failAccept {
		return nil, connect.NewError(connect.CodeInternal, errors.New("accept failed"))
	}

	n.accepts = append(n.accepts, req.Msg)

	return connect.NewResponse(&inventoryv1.RestockRequestAcceptResponse{}), nil
}

func (n *newRestocks) RestockRequestCancel(
	_ context.Context,
	req *connect.Request[inventoryv1.RestockRequestCancelRequest],
) (*connect.Response[inventoryv1.RestockRequestCancelResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	n.cancels = append(n.cancels, req.Msg)

	return connect.NewResponse(&inventoryv1.RestockRequestCancelResponse{}), nil
}

// The old stock on each rack comes in as ONE created batch per (team, warehouse), a line per product at the old
// average price, received with each unit on the new rack it stands on (old A-01 and a-01 are one). A product with a
// rack not migrated waits whole; a rack below zero is skipped; a change after the migration is not copied; a Terima
// that fails cancels its batch and acks nothing; a rename in the old system brings nothing in again.
func TestMigrateProductPlacements(t *testing.T) {
	db := san_testdb.Pool(t)
	revamp := san_testdb.DB(t)

	buf := make([]byte, 5)
	_, _ = rand.Read(buf)
	tag := hex.EncodeToString(buf)
	schema := "dmt_" + tag

	t.Cleanup(func() {
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE`)
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + `_track CASCADE`)
	})

	exec := func(target *gorm.DB, sql string, args ...any) {
		t.Helper()

		err := target.Exec(sql, args...).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	// Team and product codes are unique in the whole test database: each carries the tag.
	wh1, wh2, s1, s2 := "WH1"+tag, "WH2"+tag, "S1"+tag, "S2"+tag

	exec(db, `CREATE SCHEMA `+schema)
	exec(db, `CREATE TABLE `+schema+`.teams (id bigint PRIMARY KEY, team_code text, name text)`)
	exec(db, `CREATE TABLE `+schema+`.warehouses (id bigint PRIMARY KEY, name text)`)
	exec(db, `CREATE TABLE `+schema+`.racks (id bigint PRIMARY KEY, warehouse_id bigint, name text)`)
	exec(db, `CREATE TABLE `+schema+`.products (id bigint PRIMARY KEY, team_id bigint, ref_id text)`)
	exec(db, `CREATE TABLE `+schema+`.skus (id text PRIMARY KEY, product_id bigint)`)
	exec(db, `CREATE TABLE `+schema+`.invertory_histories (id bigint PRIMARY KEY, rack_id bigint, tx_id bigint, sku_id text, team_id bigint, count bigint, price numeric, ext_price numeric)`)
	exec(db, `INSERT INTO `+schema+`.teams VALUES (1, ?, 'Gudang Satu'), (2, ?, 'Gudang Dua'), (4, ?, 'Toko Satu'), (5, ?, 'Toko Dua'), (6, ?, 'Toko Tiga')`, wh1, wh2, s1, s2, "S3"+tag)
	// Gudang Satu was renamed: the warehouse only, not its team.
	exec(db, `INSERT INTO `+schema+`.warehouses VALUES (1, 'Gudang Satu Baru'), (2, 'Gudang Dua')`)
	exec(db, `INSERT INTO `+schema+`.racks VALUES (10, 1, 'A-01'), (11, 1, 'a-01'), (12, 1, 'B-02'), (13, 1, 'C-03'), (20, 2, 'A-01')`)
	exec(db, `INSERT INTO `+schema+`.products VALUES (100, 4, 'P-1'), (101, 4, 'P-2'), (102, 4, 'P-3'), (103, 5, 'P-4'), (104, 4, 'P-5'), (105, 4, 'P-6')`)
	exec(db, `INSERT INTO `+schema+`.skus VALUES ('s100', 100), ('s101', 101), ('s102', 102), ('s103', 103), ('s104', 104), ('s105', 105)`)
	exec(db, `INSERT INTO `+schema+`.invertory_histories VALUES
		(1, 10, NULL, 's100', 4, -3, 100, NULL),
		(2, 11, NULL, 's100', 4, -2, 110, 0),
		(3, 12, NULL, 's100', 4, -5, 90, 10),
		(4, 10, 7, 's100', 4, -100, 100, 0),
		(5, 12, NULL, 's101', 4, -3, 50, 0),
		(6, 12, NULL, 's101', 4, -1, 51, 0),
		(7, 13, NULL, 's101', 4, -1, 50, 0),
		(8, 12, NULL, 's102', 4, 2, 70, 0),
		(9, 12, NULL, 's103', 5, -1, 10, 0),
		(10, 12, NULL, 's104', 4, -1, 10, 0),
		(11, 20, NULL, 's100', 4, -1, 100, 0),
		(14, 12, NULL, 's100', 6, -1, 100, 0)`)

	// The new system: Gudang Satu with racks a-01 and b-02 (c-03 not yet); Toko Satu's P-1, P-2, P-3; Toko Dua's name
	// held by two new teams; Toko Tiga holding a unit of Toko Satu's P-1; P-5 and P-6 not migrated yet; Gudang Dua not
	// migrated.
	exec(revamp, `INSERT INTO teams (id, type, name, team_code) VALUES
		(990001, 'warehouse', 'Gudang Satu', ?),
		(990002, 'selling', 'Toko Satu', ?),
		(990003, 'selling', 'Toko Dua', ?),
		(990004, 'selling', 'Toko Dua', ?),
		(990005, 'selling', 'Toko Tiga', ?)`, wh1, s1, s2, "S2B"+tag, "S3"+tag)
	exec(revamp, `INSERT INTO products (id, team_id, product_code, name) VALUES
		(990101, 990002, ?, 'Satu'), (990102, 990002, ?, 'Dua'), (990103, 990002, ?, 'Tiga'), (990104, 990003, ?, 'Empat')`,
		s1+"-P-1", s1+"-P-2", s1+"-P-3", s2+"-P-4")
	exec(revamp, `INSERT INTO placements (id, warehouse_id, code) VALUES (990201, 990001, 'a-01'), (990202, 990001, 'b-02')`)

	query := productPlacementsQuery
	productPlacementsQuery.Name = schema + ".migrate_product_placements"
	productPlacementsQuery.Query = strings.NewReplacer(
		" invertory_histories ", " "+schema+".invertory_histories ",
		" racks ", " "+schema+".racks ",
		" warehouses ", " "+schema+".warehouses ",
		" teams ", " "+schema+".teams ",
		" skus ", " "+schema+".skus ",
		" products ", " "+schema+".products ",
	).Replace(query.Query)
	t.Cleanup(func() { productPlacementsQuery = query })

	restocks := &newRestocks{}

	mux := http.NewServeMux()
	mux.Handle(inventoryv1connect.NewRestockRequestServiceHandler(restocks))

	server := httptest.NewServer(mux)
	defer server.Close()

	client := inventoryv1connect.NewRestockRequestServiceClient(server.Client(), server.URL)

	run := func() error {
		return migrateProductPlacements(context.Background(), db, revamp, client)
	}

	acked := func() int64 {
		t.Helper()

		var n int64

		err := db.Raw(`SELECT count(*) FROM ` + schema + `_track.migrate_product_placements_view_track`).Scan(&n).Error
		if err != nil {
			t.Fatal(err)
		}

		return n
	}

	// checkBatch asserts the n-th create and accept: one line of the product, its units and price, on these racks.
	checkBatch := func(n int, productID uint64, code string, count int64, value float64, racks map[uint64]int64) {
		t.Helper()

		create := restocks.creates[n]
		if create.GetTeamId() != 990002 || create.GetWarehouseId() != 990001 || create.GetKind() != inventoryv1.RestockKind_RESTOCK_KIND_CREATE_BATCH {
			t.Fatalf("create %d = team %d, warehouse %d, kind %v; want Toko Satu's created batch in Gudang Satu", n, create.GetTeamId(), create.GetWarehouseId(), create.GetKind())
		}

		if len(create.GetItems()) != 1 {
			t.Fatalf("create %d has %d lines, want 1", n, len(create.GetItems()))
		}

		item := create.GetItems()[0]
		if item.GetProductId() != productID || item.GetProductCode() != code || item.GetCount() != count || !san_money.Equal(item.GetPriceUnit()*float64(count), value) {
			t.Fatalf("create %d's line = %d %s ×%d at %v, want %d %s ×%d worth %v", n, item.GetProductId(), item.GetProductCode(), item.GetCount(), item.GetPriceUnit(), productID, code, count, value)
		}

		accept := restocks.accepts[len(restocks.accepts)-1]
		if accept.GetTeamId() != 990001 || accept.GetRequestId() != 500+uint64(n)+1 || len(accept.GetLines()) != 1 {
			t.Fatalf("accept = team %d, restock %d, %d lines; want Gudang Satu receiving restock %d, 1 line", accept.GetTeamId(), accept.GetRequestId(), len(accept.GetLines()), 500+n+1)
		}

		line := accept.GetLines()[0]
		got := map[uint64]int64{}

		for _, placement := range line.GetPlacements() {
			got[placement.GetPlacementId()] = placement.GetQuantity()
		}

		if line.GetItemId() != (500+uint64(n)+1)*100+1 || line.GetReceivedCount() != count || len(got) != len(racks) {
			t.Fatalf("accept line = item %d, %d received, racks %v; want %d received, racks %v", line.GetItemId(), line.GetReceivedCount(), got, count, racks)
		}

		for rack, units := range racks {
			if got[rack] != units {
				t.Fatalf("accept placements %v, want %v", got, racks)
			}
		}
	}

	err := run()
	if err != nil {
		t.Fatalf("first run: %v", err)
	}

	// 10 rows; P-1's three racks (A-01 and a-01 onto one) and P-3 below zero acked; P-2 (rack C-03), P-4 (Toko Dua's
	// shared name), P-5 (not migrated), Toko Tiga's unit of P-1 (not its product) and Gudang Dua's wait.
	if len(restocks.creates) != 1 || len(restocks.accepts) != 1 {
		t.Fatalf("first run: %d creates, %d accepts; want 1 each", len(restocks.creates), len(restocks.accepts))
	}

	checkBatch(0, 990101, s1+"-P-1", 10, 1020, map[uint64]int64{990201: 5, 990202: 5})

	if n := acked(); n != 4 {
		t.Errorf("%d rows acknowledged after the first run, want 4", n)
	}

	// Rack c-03 migrated: P-2 comes in whole, at 251 / 5; P-1 is not sent again.
	exec(revamp, `INSERT INTO placements (id, warehouse_id, code) VALUES (990203, 990001, 'c-03')`)

	err = run()
	if err != nil {
		t.Fatalf("second run: %v", err)
	}

	if len(restocks.creates) != 2 {
		t.Fatalf("second run: %d creates in all, want 2", len(restocks.creates))
	}

	checkBatch(1, 990102, s1+"-P-2", 5, 251, map[uint64]int64{990202: 4, 990203: 1})

	if n := acked(); n != 6 {
		t.Errorf("%d rows acknowledged after the second run, want 6", n)
	}

	// One more P-1 unit on B-02 after its migration (not copied), and P-6 migrated with 2 units on A-01 — whose Terima
	// fails: the batch is cancelled, nothing acked, the run stops.
	exec(db, `INSERT INTO `+schema+`.invertory_histories VALUES (12, 12, NULL, 's100', 4, -1, 90, 10), (13, 10, NULL, 's105', 4, -2, 30, 0)`)
	exec(revamp, `INSERT INTO products (id, team_id, product_code, name) VALUES (990105, 990002, ?, 'Enam')`, s1+"-P-6")

	restocks.failAccept = true

	err = run()
	if err == nil || !strings.Contains(err.Error(), "accept failed") {
		t.Fatalf("third run: err %v, want the Terima's failure", err)
	}

	if len(restocks.creates) != 3 || len(restocks.creates[2].GetItems()) != 1 || restocks.creates[2].GetItems()[0].GetProductId() != 990105 {
		t.Fatalf("third run: creates %d, want a third holding P-6 only", len(restocks.creates))
	}

	if len(restocks.cancels) != 1 || restocks.cancels[0].GetRequestId() != 503 || restocks.cancels[0].GetTeamId() != 990002 {
		t.Fatalf("cancels %v, want restock 503 cancelled by Toko Satu", restocks.cancels)
	}

	if n := acked(); n != 6 {
		t.Errorf("%d rows acknowledged after the failed Terima, want still 6", n)
	}

	restocks.failAccept = false

	err = run()
	if err != nil {
		t.Fatalf("fourth run: %v", err)
	}

	if len(restocks.creates) != 4 {
		t.Fatalf("fourth run: %d creates in all, want 4", len(restocks.creates))
	}

	checkBatch(3, 990105, s1+"-P-6", 2, 60, map[uint64]int64{990201: 2})

	if n := acked(); n != 7 {
		t.Errorf("%d rows acknowledged after the fourth run, want 7", n)
	}

	// Renames in the old system after the migration: the key is the old ids, so the rows arrive modified — nothing
	// brought in again, every ack kept.
	exec(db, `UPDATE `+schema+`.teams SET name = 'Toko Satu Lama' WHERE id = 4`)
	exec(db, `UPDATE `+schema+`.warehouses SET name = 'Gudang Satu Lama' WHERE id = 1`)
	exec(db, `UPDATE `+schema+`.racks SET name = 'A-01-Lama' WHERE id = 10`)

	err = run()
	if err != nil {
		t.Fatalf("run after the renames: %v", err)
	}

	if len(restocks.creates) != 4 {
		t.Errorf("run after the renames: %d creates in all, want still 4", len(restocks.creates))
	}

	if n := acked(); n != 7 {
		t.Errorf("%d rows acknowledged after the renames, want still 7", n)
	}
}
