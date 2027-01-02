package migration

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sort"
	"strings"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

type ProductPlacement struct {
	OldPlacementKey   int64
	Count             int64
	Value             float64
	RackName          string
	WarehouseName     string
	WarehouseTeamCode string
	TeamName          string
	ProductTeamName   string
	ProductCode       string
}

// productPlacementsQuery is what `migrate product-placements` tracks: the units on each old rack now (an
// invertory_histories piece with no tx_id is on its rack; its count is negative), per stock team and product. Added to
// the query: old_placement_key, the row's identifier — a 64-bit hash of the OLD ids (warehouse, rack, stock team,
// product; owner B, 2026-12-30): ids never change, so renaming a warehouse, rack or team makes the row modified (not
// copied), never deleted-and-new (brought in twice); md5, not hashtext, so the key is the same on every Postgres
// version; value — each piece at price + ext_price, as the old system values its ready stock — for the batch's price;
// the warehouse's team code (a renamed warehouse keeps it, as in `migrate racks`); the product's team name, to find the
// product the way `migrate products` named it. A var only so a test can point it at scratch tables.
var productPlacementsQuery = san_table_mirroring.TrackedQuery{
	Name: "public.migrate_product_placements",
	Query: `select
	('x' || substr(md5(concat_ws('-', w.id, r.id, ih.team_id, p.id)), 1, 16))::bit(64)::bigint as old_placement_key,
	sum(ih.count * -1) as count,
	sum(ih.count * -1 * (ih.price + coalesce(ih.ext_price, 0))) as value,
	coalesce(r.name, '') as rack_name,
	coalesce(w.name, '') as warehouse_name,
	coalesce(wt.team_code, '') as warehouse_team_code,
	coalesce(t.name, '') as team_name,
	coalesce(pt.name, '') as product_team_name,
	coalesce(p.ref_id, '') as product_code
from invertory_histories ih
join racks r on r.id = ih.rack_id
join warehouses w on w.id = r.warehouse_id
join teams wt on wt.id = w.id
join teams t on t.id = ih.team_id
join skus s on s.id = ih.sku_id
join products p on p.id = s.product_id
join teams pt on pt.id = p.team_id
where
	ih.tx_id is null
group by
	w.id,
	r.id,
	ih.team_id,
	p.id,
	r.name,
	w.name,
	wt.team_code,
	t.name,
	pt.name,
	p.ref_id`,
	IdentifierField: []string{"old_placement_key"},
}

// revampStockProduct and revampRack are the new system's rows, read straight from the revamp database.
type revampStockProduct struct {
	ID          uint64
	TeamID      uint64
	ProductCode string
	Name        string
	Archived    bool
}

type revampRack struct {
	ID          uint64
	WarehouseID uint64
	Code        string
}

type rackKey struct {
	warehouseID uint64
	code        string
}

// placedProduct is one product of one team in one warehouse: every old rack row of it this run, and whether one of
// them waits — then the whole product waits, so its units become ONE batch.
type placedProduct struct {
	product *revampStockProduct
	count   int64
	value   float64
	racks   map[uint64]int64 // new rack id → units
	waiting bool
	changes []san_table_mirroring.Change[*ProductPlacement]
}

// createdBatch is what one (team, warehouse) gets: one created batch, a line per product.
type createdBatch struct {
	team      *revampTeam
	warehouse *revampTeam
	products  map[uint64]*placedProduct
}

type batchKey struct {
	teamID      uint64
	warehouseID uint64
}

type ProductPlacementMigrationAction cli.ActionFunc

func NewProductPlacementMigrationAction(
	migrationDB *database.MigrationDatabase,
	restockServiceClient inventoryv1connect.RestockRequestServiceClient,
) ProductPlacementMigrationAction {
	db := migrationDB.Old()

	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		return migrateProductPlacements(ctx, db, migrationDB.New(), restockServiceClient)
	}
}

// migrateProductPlacements brings the old stock in as created batches (the-selling-owner-creates-a-batch: opening
// stock): per (team, warehouse) one created batch, a line per product at the old average price (owner A, 2026-12-30),
// received at once with every unit on the new rack it stands on. The rows are collected first and the batches made
// after, so a product's units on several racks are one line.
func migrateProductPlacements(
	ctx context.Context,
	db *gorm.DB,
	revamp *gorm.DB,
	restockServiceClient inventoryv1connect.RestockRequestServiceClient,
) error {
	var teams []*revampTeam

	err := revamp.WithContext(ctx).
		Raw(`SELECT id, name, team_code, type FROM teams WHERE deleted = false`).
		Scan(&teams).
		Error
	if err != nil {
		return fmt.Errorf("reading the new teams: %w", err)
	}

	teamsByCode := map[string]*revampTeam{}
	teamsByName := map[string][]*revampTeam{}

	for _, team := range teams {
		teamsByCode[team.TeamCode] = team
		teamsByName[team.Name] = append(teamsByName[team.Name], team)
	}

	var racks []*revampRack

	err = revamp.WithContext(ctx).
		Raw(`SELECT id, warehouse_id, code FROM placements WHERE deleted_at IS NULL`).
		Scan(&racks).
		Error
	if err != nil {
		return fmt.Errorf("reading the new racks: %w", err)
	}

	racksByCode := map[rackKey]*revampRack{}
	for _, rack := range racks {
		racksByCode[rackKey{warehouseID: rack.WarehouseID, code: rack.Code}] = rack
	}

	// The new products by code, each read once per run (a miss too).
	products := map[string]*revampStockProduct{}

	findProduct := func(code string) (*revampStockProduct, error) {
		product, read := products[code]
		if read {
			return product, nil
		}

		var rows []*revampStockProduct

		err := revamp.WithContext(ctx).
			Raw(`SELECT id, team_id, product_code, name, archived FROM products WHERE product_code = ?`, code).
			Scan(&rows).
			Error
		if err != nil {
			return nil, fmt.Errorf("finding product %s: %w", code, err)
		}

		if len(rows) > 0 {
			product = rows[0]
		}

		products[code] = product

		return product, nil
	}

	batches := map[batchKey]*createdBatch{}
	query := productPlacementsQuery

	err = san_table_mirroring.TrackWithQuery(ctx, db, &query, func(ctx context.Context, change san_table_mirroring.Change[*ProductPlacement]) error {
		// Gone from the old system: the stock it brought in stays.
		if change.Change == san_table_mirroring.ChangeTypeDeleted {
			slog.Info("old rack stock gone from the old system, the new batch is kept", "key", change.Key)
			return change.Ack(db)
		}

		// Acked before, so brought in before: copying the change would mint the units a second time.
		if change.Change == san_table_mirroring.ChangeTypeModified {
			row := change.Data
			slog.Warn("old rack stock changed after its migration, not copied", "key", change.Key, "warehouse", row.WarehouseName, "rack", row.RackName, "team", row.TeamName, "product_code", row.ProductCode, "count", row.Count)
			return change.Ack(db)
		}

		row := change.Data

		// Not acked in any of these: fixed in the old system or the new one, the next run takes it.
		warehouse := teamsByCode[row.WarehouseTeamCode]
		if warehouse == nil {
			slog.Warn("warehouse not in the new system yet: run `migrate teams` first", "warehouse", row.WarehouseName, "team", row.WarehouseTeamCode, "product_code", row.ProductCode)
			return nil
		}

		if warehouse.Type != "warehouse" {
			slog.Warn("the warehouse's team is not a warehouse in the new system", "warehouse", row.WarehouseName, "team", row.WarehouseTeamCode, "type", warehouse.Type)
			return nil
		}

		team := teamsByName[row.TeamName]
		if len(team) != 1 {
			slog.Warn("the stock's team not in the new system, or its name held by several new teams", "team", row.TeamName, "matches", len(team), "product_code", row.ProductCode)
			return nil
		}

		productTeam := teamsByName[row.ProductTeamName]
		if len(productTeam) != 1 {
			slog.Warn("the product's team not in the new system, or its name held by several new teams", "team", row.ProductTeamName, "matches", len(productTeam), "product_code", row.ProductCode)
			return nil
		}

		part := strings.TrimSpace(row.ProductCode)
		if part == "" || productTeam[0].TeamCode == "" {
			slog.Warn("no product code to find the new product by", "product_code", row.ProductCode, "team", row.ProductTeamName, "warehouse", row.WarehouseName)
			return nil
		}

		// The code `migrate products` gave it: the team's code in front of the old one.
		code := productTeam[0].TeamCode + "-" + part

		product, err := findProduct(code)
		if err != nil {
			return err
		}

		if product == nil {
			slog.Warn("product not in the new system yet: run `migrate products` first", "code", code, "warehouse", row.WarehouseName)
			return nil
		}

		if product.Archived {
			slog.Warn("product archived in the new system, its stock is not brought in", "code", code, "warehouse", row.WarehouseName)
			return nil
		}

		// A created batch carries only its team's own products.
		if product.TeamID != team[0].ID {
			slog.Warn("stock held by another team than the product's owner", "code", code, "stock_team", row.TeamName, "warehouse", row.WarehouseName)
			return nil
		}

		// Nothing on the rack: nothing to bring in.
		if row.Count <= 0 {
			if row.Count < 0 {
				slog.Warn("old rack below zero, skipped", "warehouse", row.WarehouseName, "rack", row.RackName, "code", code, "count", row.Count)
			}

			return change.Ack(db)
		}

		key := batchKey{teamID: team[0].ID, warehouseID: warehouse.ID}

		batch := batches[key]
		if batch == nil {
			batch = &createdBatch{team: team[0], warehouse: warehouse, products: map[uint64]*placedProduct{}}
			batches[key] = batch
		}

		placed := batch.products[product.ID]
		if placed == nil {
			placed = &placedProduct{product: product, racks: map[uint64]int64{}}
			batch.products[product.ID] = placed
		}

		// The rack by the code `migrate racks` gave it: old A-01 and a-01 are one new rack.
		placementCode, _ := rackCode(row.RackName)

		rack := racksByCode[rackKey{warehouseID: warehouse.ID, code: placementCode}]
		if rack == nil {
			slog.Warn("rack not in the new system yet: run `migrate racks` first — the product waits", "warehouse", row.WarehouseName, "rack", row.RackName, "code", code)

			placed.waiting = true

			return nil
		}

		placed.count += row.Count
		placed.value += row.Value
		placed.racks[rack.ID] += row.Count
		placed.changes = append(placed.changes, change)

		return nil
	})
	if err != nil {
		return err
	}

	keys := make([]batchKey, 0, len(batches))
	for key := range batches {
		keys = append(keys, key)
	}

	sort.Slice(keys, func(i, j int) bool {
		if keys[i].warehouseID != keys[j].warehouseID {
			return keys[i].warehouseID < keys[j].warehouseID
		}

		return keys[i].teamID < keys[j].teamID
	})

	for _, key := range keys {
		err := bringInCreatedBatch(ctx, db, restockServiceClient, batches[key])
		if err != nil {
			return err
		}
	}

	return nil
}

// bringInCreatedBatch creates one created batch for a (team, warehouse), receives it with every unit on its rack, then
// acks the rows it carried. A Terima that fails cancels the batch, so a later run does not bring the units in twice.
func bringInCreatedBatch(
	ctx context.Context,
	db *gorm.DB,
	restockServiceClient inventoryv1connect.RestockRequestServiceClient,
	batch *createdBatch,
) error {
	placed := make([]*placedProduct, 0, len(batch.products))

	for _, product := range batch.products {
		if product.waiting || product.count <= 0 {
			continue
		}

		placed = append(placed, product)
	}

	if len(placed) == 0 {
		return nil
	}

	sort.Slice(placed, func(i, j int) bool { return placed[i].product.ID < placed[j].product.ID })

	items := make([]*inventoryv1.RestockRequestItem, 0, len(placed))
	units := int64(0)

	for _, product := range placed {
		units += product.count

		items = append(items, &inventoryv1.RestockRequestItem{
			ProductId:   product.product.ID,
			ProductCode: product.product.ProductCode,
			Name:        product.product.Name,
			Count:       product.count,
			// The old average: the batch is worth what the old stock was (owner A, 2026-12-30). Never rounded
			// (the-backend-never-rounds-money).
			PriceUnit: product.value / float64(product.count),
		})
	}

	created, err := restockServiceClient.RestockRequestCreate(ctx, connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId:      batch.team.ID,
		WarehouseId: batch.warehouse.ID,
		Kind:        inventoryv1.RestockKind_RESTOCK_KIND_CREATE_BATCH,
		Items:       items,
		Note:        "Stok dari sistem lama (data_migrate)",
	}))
	if err != nil {
		return fmt.Errorf("creating the batch of %s in %s: %w", batch.team.Name, batch.warehouse.Name, err)
	}

	request := created.Msg.GetRequest()

	itemIDs := map[uint64]uint64{}
	for _, item := range request.GetItems() {
		itemIDs[item.GetProductId()] = item.GetId()
	}

	lines := make([]*inventoryv1.RestockRequestReceivedLine, 0, len(placed))

	for _, product := range placed {
		rackIDs := make([]uint64, 0, len(product.racks))
		for rackID := range product.racks {
			rackIDs = append(rackIDs, rackID)
		}

		sort.Slice(rackIDs, func(i, j int) bool { return rackIDs[i] < rackIDs[j] })

		placements := make([]*inventoryv1.RestockPlacement, 0, len(rackIDs))
		for _, rackID := range rackIDs {
			placements = append(placements, &inventoryv1.RestockPlacement{PlacementId: rackID, Quantity: product.racks[rackID]})
		}

		lines = append(lines, &inventoryv1.RestockRequestReceivedLine{
			ItemId:        itemIDs[product.product.ID],
			ReceivedCount: product.count,
			Placements:    placements,
		})
	}

	_, err = restockServiceClient.RestockRequestAccept(ctx, connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId:    batch.warehouse.ID,
		RequestId: request.GetId(),
		Lines:     lines,
	}))
	if err != nil {
		_, cancelErr := restockServiceClient.RestockRequestCancel(ctx, connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
			TeamId:    batch.team.ID,
			RequestId: request.GetId(),
		}))

		return errors.Join(
			fmt.Errorf("receiving created batch %d of %s in %s: %w", request.GetId(), batch.team.Name, batch.warehouse.Name, err),
			cancelErr,
		)
	}

	for _, product := range placed {
		for _, change := range product.changes {
			err := change.Ack(db)
			if err != nil {
				return fmt.Errorf("acknowledging created batch %d's rows: %w", request.GetId(), err)
			}
		}
	}

	slog.Info("old stock brought in as a created batch", "team", batch.team.Name, "warehouse", batch.warehouse.Name, "restock", request.GetId(), "products", len(placed), "units", units)

	return nil
}
