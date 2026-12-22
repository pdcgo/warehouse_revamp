package inventory_v1_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A REFUSAL NAMES THE PRODUCT — AND THE RACK — IT IS ABOUT (#527 phase E; a-move-is-all-or-nothing: *"the error names
// the product"*; each-service-declares-its-refusals-as-one-error-oneof, ⚠ *my spec* 1). Each family's refusal is asked
// over HTTP through the app's own mount (inventory_service.NewRegister), so it passes RefusalNames: the case carries the
// product's name (the rack's code) beside its id — read from the ProductReader after the refusal, in one call — and the
// message is the server's sentence as before. A reader that fails leaves the case unnamed and the refusal a refusal; a
// rack of another warehouse stays unnamed.

// rnClients are the inventory services a test asks over HTTP.
type rnClients struct {
	racks     inventoryv1connect.RackServiceClient
	inventory inventoryv1connect.InventoryServiceClient
	transfers inventoryv1connect.WarehouseTransferServiceClient
	shipments inventoryv1connect.CustomShipmentServiceClient
	founds    inventoryv1connect.FoundRequestServiceClient
	takes     inventoryv1connect.OrderTransactionServiceClient
}

// rnServer mounts svc the way the app does — inventory_service.NewRegister — behind a stand-in for the shared chain that
// leaves the caller `as` makes on every request, as the access interceptor would.
func rnServer(t *testing.T, svc *inventory_v1.Service, as func(context.Context) context.Context) rnClients {
	t.Helper()

	caller := connect.UnaryInterceptorFunc(func(next connect.UnaryFunc) connect.UnaryFunc {
		return func(ctx context.Context, req connect.AnyRequest) (connect.AnyResponse, error) {
			return next(as(ctx), req)
		}
	})

	mux := http.NewServeMux()
	inventory_service.NewRegister(mux, svc, connect.WithInterceptors(caller))()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	client := server.Client()

	return rnClients{
		racks:     inventoryv1connect.NewRackServiceClient(client, server.URL),
		inventory: inventoryv1connect.NewInventoryServiceClient(client, server.URL),
		transfers: inventoryv1connect.NewWarehouseTransferServiceClient(client, server.URL),
		shipments: inventoryv1connect.NewCustomShipmentServiceClient(client, server.URL),
		founds:    inventoryv1connect.NewFoundRequestServiceClient(client, server.URL),
		takes:     inventoryv1connect.NewOrderTransactionServiceClient(client, server.URL),
	}
}

// rnUser is a person and nothing else, as ctxUser.
func rnUser(id uint64) func(context.Context) context.Context {
	return func(ctx context.Context) context.Context {
		return san_auth.WithIdentity(ctx, &role_basev1.Identity{IdentityId: id, Username: "tester"})
	}
}

// rnAs is a person in a team as a role, as ctxAs.
func rnAs(id, scope uint64, role role_basev1.Role) func(context.Context) context.Context {
	return func(ctx context.Context) context.Context {
		ctx = san_auth.WithIdentity(ctx, &role_basev1.Identity{IdentityId: id})
		ctx = san_auth.WithScope(ctx, scope)

		return san_auth.WithCallerRole(ctx, role)
	}
}

// rnFacts is the shelf fixture's products (otFacts) as product_service names them.
func rnFacts() fakeFacts {
	facts := otFacts()

	for id, name := range map[uint64]string{otKaosHitam: "Kaos Hitam", otKaosPolos: "Kaos Polos", otKaosMerah: "Kaos Merah"} {
		fact := facts[id]
		fact.Name = name
		facts[id] = fact
	}

	return facts
}

// rnReader is a product reader that counts its Facts calls — and fails every one when `fail`.
type rnReader struct {
	fakeFacts
	calls int
	fail  bool
}

func (r *rnReader) Facts(ctx context.Context, team uint64, ids []uint64) (map[uint64]inventory_v1.ProductFact, error) {
	r.calls++
	if r.fail {
		return nil, errors.New("product_service is unreachable")
	}

	return r.fakeFacts.Facts(ctx, team, ids)
}

// rnSays fails unless the refusal's message still says the server's sentence.
func rnSays(t *testing.T, err error, sentence string) {
	t.Helper()

	if !strings.Contains(err.Error(), sentence) {
		t.Errorf("message %q — want the server's sentence %q, unchanged", err.Error(), sentence)
	}
}

// rnShortNames is each short line's name by its product.
func rnShortNames(lines []*inventoryv1.ShortLine) map[uint64]string {
	out := make(map[uint64]string, len(lines))
	for _, l := range lines {
		out[l.GetProductId()] = l.GetProductName()
	}

	return out
}

// A MOVE OR A SAMPLE NAMES THE PRODUCT (a-move-is-all-or-nothing): Rak A holds Kaos Polos 2 — a move of 3 is refused
// rack_short naming Kaos Polos; Kaos Merah is not on Rak B — a sample of it is refused not_on_the_rack naming it. A move
// that fits asks product_service nothing; a refused one asks it once.
func TestRefusalNames_AMoveOrASampleNamesTheProduct(t *testing.T) {
	_, db, rakA, rakB := otStocked(t)
	reader := &rnReader{fakeFacts: rnFacts()}
	c := rnServer(t, inventory_v1.NewService(db, nil, nil, nil, nil, reader, nil, nil, nil, nil), rnUser(8))

	_, err := c.racks.RackMove(context.Background(), connect.NewRequest(&inventoryv1.RackMoveRequest{
		TeamId: otWarehouse, FromRackId: rakA, Lines: []*inventoryv1.RackMoveLine{moveLine(otKaosHitam, 1, rakB)},
	}))
	if err != nil || reader.calls != 0 {
		t.Fatalf("a move that fits: err %v, %d product reads — want it moved, asking nothing", err, reader.calls)
	}

	_, err = c.racks.RackMove(context.Background(), connect.NewRequest(&inventoryv1.RackMoveRequest{
		TeamId: otWarehouse, FromRackId: rakA,
		Lines: []*inventoryv1.RackMoveLine{moveLine(otKaosHitam, 1, rakB), moveLine(otKaosPolos, 3, rakB)},
	}))
	wantCode(t, err, connect.CodeFailedPrecondition, "3 Kaos Polos off Rak A, which holds 2")
	wantCase(t, err, "rack_short")
	rnSays(t, err, fmt.Sprintf("product %d: 3 wanted, the rack holds 2", otKaosPolos))

	short := refusalOf(t, err).GetRackShort()
	if short.GetProductId() != otKaosPolos || short.GetProductName() != "Kaos Polos" || short.GetWanted() != 3 ||
		short.GetAvailable() != 2 {
		t.Fatalf("rack_short = %v, want Kaos Polos (%d): 3 wanted, 2 held", short, otKaosPolos)
	}

	if reader.calls != 1 {
		t.Fatalf("%d product reads for one refusal, want 1", reader.calls)
	}

	_, err = c.racks.RackSample(context.Background(), connect.NewRequest(&inventoryv1.RackSampleRequest{
		TeamId: otWarehouse, RackId: rakB, Recipient: "Budi",
		Lines: []*inventoryv1.RackSampleLine{{ProductId: otKaosPolos, Quantity: 1}, {ProductId: otKaosMerah, Quantity: 1}},
	}))
	wantCode(t, err, connect.CodeFailedPrecondition, "Kaos Merah is not on Rak B")
	wantCase(t, err, "not_on_the_rack")

	if got := refusalOf(t, err).GetNotOnTheRack(); got.GetProductId() != otKaosMerah || got.GetProductName() != "Kaos Merah" {
		t.Fatalf("not_on_the_rack = %v, want Kaos Merah (%d)", got, otKaosMerah)
	}
}

// A READ THAT FAILS LEAVES THE REFUSAL AS IT WAS: product_service down, the move is still refused rack_short with its
// code, its sentence and every fact — the name empty (the screen says *the product*), never an Internal.
func TestRefusalNames_AReadThatFailsLeavesTheRefusalUnnamed(t *testing.T) {
	_, db, rakA, rakB := otStocked(t)
	reader := &rnReader{fakeFacts: rnFacts(), fail: true}
	c := rnServer(t, inventory_v1.NewService(db, nil, nil, nil, nil, reader, nil, nil, nil, nil), rnUser(8))

	_, err := c.racks.RackMove(context.Background(), connect.NewRequest(&inventoryv1.RackMoveRequest{
		TeamId: otWarehouse, FromRackId: rakA, Lines: []*inventoryv1.RackMoveLine{moveLine(otKaosPolos, 3, rakB)},
	}))
	wantCode(t, err, connect.CodeFailedPrecondition, "the reader failing")
	wantCase(t, err, "rack_short")
	rnSays(t, err, fmt.Sprintf("product %d: 3 wanted, the rack holds 2", otKaosPolos))

	short := refusalOf(t, err).GetRackShort()
	if short.GetProductId() != otKaosPolos || short.GetProductName() != "" || short.GetWanted() != 3 || short.GetAvailable() != 2 {
		t.Fatalf("rack_short = %v, want product %d unnamed: 3 wanted, 2 held", short, otKaosPolos)
	}

	if reader.calls != 1 {
		t.Fatalf("%d product reads, want the one that failed", reader.calls)
	}
}

// AN ADJUST NAMES THE PRODUCT IT HAS TOO FEW OF: 999 of Kaos Hitam's batch damaged on Rak A, which holds 5.
func TestRefusalNames_AnAdjustNamesTheProductItHasTooFewOf(t *testing.T) {
	f := opnameStocked(t)
	c := rnServer(t, f.svc, rnAs(opBudi, otWarehouse, role_basev1.Role_ROLE_WAREHOUSE_ADMIN))

	var batch uint64

	err := f.db.Raw(`SELECT id FROM batches WHERE warehouse_id = ? AND product_id = ? ORDER BY id LIMIT 1`,
		otWarehouse, otKaosHitam).Scan(&batch).Error
	if err != nil || batch == 0 {
		t.Fatalf("Kaos Hitam's batch: %d, %v", batch, err)
	}

	_, err = c.inventory.StockAdjust(context.Background(), connect.NewRequest(&inventoryv1.StockAdjustRequest{
		WarehouseId: otWarehouse, ProductId: otKaosHitam, Place: &inventoryv1.StockAdjustRequest_RackId{RackId: f.rakA},
		ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_DAMAGED, BatchId: batch, Quantity: 999,
	}))
	wantCode(t, err, connect.CodeFailedPrecondition, "999 damaged of a batch holding 8")
	wantCase(t, err, "not_enough_stock")
	rnSays(t, err, fmt.Sprintf("product %d: 999 wanted", otKaosHitam))

	if got := refusalOf(t, err).GetNotEnoughStock(); got.GetProductId() != otKaosHitam || got.GetProductName() != "Kaos Hitam" ||
		got.GetWanted() != 999 {
		t.Fatalf("not_enough_stock = %v, want Kaos Hitam (%d), 999 wanted", got, otKaosHitam)
	}
}

// A TRANSFER NAMES EVERY SHORT LINE, each by its own product: 8 Kaos Hitam of 7 and 5 Kaos Polos of 4 at A.
func TestRefusalNames_ATransferNamesEveryShortLine(t *testing.T) {
	f := wtStocked(t)
	c := rnServer(t, f.svc, rnUser(wtSeller))

	_, err := c.transfers.WarehouseTransferCreate(context.Background(), connect.NewRequest(&inventoryv1.WarehouseTransferCreateRequest{
		TeamId: otMelati, FromWarehouseId: wtA, ToWarehouseId: wtB,
		Lines: []*inventoryv1.WarehouseTransferLine{wtLine(wtKaosHitam, 8), wtLine(wtKaosPolos, 5)},
	}))
	wantCode(t, err, connect.CodeFailedPrecondition, "8 Kaos Hitam of 7, 5 Kaos Polos of 4")
	wantCase(t, err, "transfer_short")
	rnSays(t, err, "not enough stock at the sending warehouse")

	names := rnShortNames(refusalOf(t, err).GetTransferShort().GetLines())
	if len(names) != 2 || names[wtKaosHitam] != "Kaos Hitam" || names[wtKaosPolos] != "Kaos Polos" {
		t.Fatalf("short lines named %v, want Kaos Hitam and Kaos Polos, each on its own line", names)
	}
}

// A SAMPLE AND A RESHIP NAME THEIR SHORT LINES: the sample's two (8 Kaos Hitam of 7, 5 Kaos Polos of 4), the reship's
// Widget line (2 more of a line with 1 left to send back).
func TestRefusalNames_ASampleOrAReshipNamesItsShortLines(t *testing.T) {
	f := csStocked(t)
	c := rnServer(t, f.svc, rnUser(wtSeller))

	_, err := c.shipments.CustomShipmentCreate(context.Background(),
		connect.NewRequest(csSample("k-1", csProduct(wtKaosHitam, 8), csProduct(wtKaosPolos, 5))))
	wantCode(t, err, connect.CodeFailedPrecondition, "8 Kaos Hitam of 7, 5 Kaos Polos of 4")
	wantCase(t, err, "custom_shipment_short")
	rnSays(t, err, "not enough stock in the warehouse")

	names := rnShortNames(refusalOf(t, err).GetCustomShipmentShort().GetLines())
	if len(names) != 2 || names[wtKaosHitam] != "Kaos Hitam" || names[wtKaosPolos] != "Kaos Polos" {
		t.Fatalf("short lines named %v, want Kaos Hitam and Kaos Polos, each on its own line", names)
	}

	f.mustCreate(t, f.csReship("r-1", csRestockLine(f.line[csWidget], 2)))

	_, err = c.shipments.CustomShipmentCreate(context.Background(),
		connect.NewRequest(f.csReship("r-2", csRestockLine(f.line[csWidget], 2))))
	wantCode(t, err, connect.CodeFailedPrecondition, "2 more of a line with 1 left")
	wantCase(t, err, "reship_short")
	rnSays(t, err, "line "+itoa(f.line[csWidget]))

	lines := refusalOf(t, err).GetReshipShort().GetLines()
	if len(lines) != 1 || lines[0].GetProductId() != csWidget || lines[0].GetProductName() != "Widget" {
		t.Fatalf("reship_short lines = %v, want the Widget line, named", lines)
	}
}

// A GOODS-MISSING NOTE NAMES THE PRODUCT AND THE RACK. The sample's take drew Kaos Hitam 3 off Rak A and 1 off Rak B:
// 2 missing on Rak B is refused naming Kaos Hitam and rak-b; Rak A twice names rak-a; a rack of the other building is
// not this warehouse's to name — its code stays empty.
func TestRefusalNames_AGoodsMissingNoteNamesTheProductAndTheRack(t *testing.T) {
	f := csStocked(t)
	sample := f.mustCreate(t, csSample("k-1", csProduct(wtKaosHitam, 4)))
	hitam := csItemOf(t, sample, wtKaosHitam).GetId()
	c := rnServer(t, f.svc, rnUser(wtStaffA))

	report := func(lines ...*inventoryv1.CustomShipmentMissingLine) error {
		_, err := c.shipments.CustomShipmentMissingReport(context.Background(),
			connect.NewRequest(&inventoryv1.CustomShipmentMissingReportRequest{TeamId: wtA, Id: sample.GetId(), Lines: lines}))

		return err
	}

	err := report(missingLine(hitam, f.rakB, 2))
	wantCode(t, err, connect.CodeInvalidArgument, "2 missing on Rak B, where the take drew 1")
	wantCase(t, err, "missing_too_many")
	rnSays(t, err, fmt.Sprintf("line %d (product %d), rack %d — 2 missing, 1 there", hitam, wtKaosHitam, f.rakB))

	if got := refusalOf(t, err).GetMissingTooMany(); got.GetProductName() != "Kaos Hitam" || got.GetRackCode() != "rak-b" ||
		got.GetRackId() != f.rakB || got.GetMissing() != 2 || got.GetThere() != 1 {
		t.Fatalf("missing_too_many = %v, want Kaos Hitam on rak-b: 2 missing, 1 there", got)
	}

	err = report(missingLine(hitam, f.rakA, 1), missingLine(hitam, f.rakA, 1))
	wantCode(t, err, connect.CodeInvalidArgument, "Rak A twice")
	wantCase(t, err, "missing_line_twice")

	if got := refusalOf(t, err).GetMissingLineTwice(); got.GetRackId() != f.rakA || got.GetRackCode() != "rak-a" {
		t.Fatalf("missing_line_twice = %v, want rak-a", got)
	}

	err = report(missingLine(hitam, f.rakB1, 1))
	wantCode(t, err, connect.CodeInvalidArgument, "a rack of the other building")
	wantCase(t, err, "missing_rack")

	if got := refusalOf(t, err).GetMissingRack(); got.GetRackId() != f.rakB1 || got.GetRackCode() != "" {
		t.Fatalf("missing_rack = %v, want rack %d, unnamed — another warehouse's rack", got, f.rakB1)
	}
}

// A RETURN THAT DOES NOT FIT NAMES THE PRODUCT: 2 Kaos Hitam counted of the 3 the take drew. (Over HTTP; selling's
// return accept calls it in process, past the interceptor, and gets the case unnamed.)
func TestRefusalNames_AReturnThatDoesNotFitNamesTheProduct(t *testing.T) {
	f := rtStocked(t)
	c := rnServer(t, f.svc, rnUser(rtCrew))

	_, err := c.takes.OrderTransactionReturn(context.Background(), connect.NewRequest(&inventoryv1.OrderTransactionReturnRequest{
		TeamId: rtReturnWarehouse, SellingTeamId: otMelati, TakeTransactionId: f.take, Description: "return of order #12",
		Lines: []*inventoryv1.OrderTransactionReturnLine{rtLine(otKaosHitam, otKaosHitam, 0, 2, 0, 0, f.rakR1), f.wholePolos()},
	}))
	wantCode(t, err, connect.CodeInvalidArgument, "2 Kaos Hitam of the 3 the take drew")
	wantCase(t, err, "return_count_mismatch")
	rnSays(t, err, fmt.Sprintf("product %d", otKaosHitam))

	if got := refusalOf(t, err).GetReturnCountMismatch(); got.GetProductId() != otKaosHitam || got.GetProductName() != "Kaos Hitam" {
		t.Fatalf("return_count_mismatch = %v, want Kaos Hitam (%d)", got, otKaosHitam)
	}
}

// A FOUND OF A LOST ORDER NAMES THE PRODUCT: Sinar's lost order 9306 took 2 Kaos Polos — a found of Kaos Ungu (its take
// never drew it) is refused order_found_not_taken naming Kaos Ungu, 3 Kaos Polos order_found_more_than_taken naming
// Kaos Polos.
func TestRefusalNames_AFoundOfALostOrderNamesTheProduct(t *testing.T) {
	f := lostOrderStocked(t)

	sinar, err := f.svc.OrderTransactionCreate(ctxUser(8), connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
		TeamId: otSinar, IdempotencyKey: "key-lost-9306", WarehouseId: otWarehouse,
		Lines: []*inventoryv1.OrderTransactionLine{{ProductId: otKaosPolos, Quantity: 2}},
	}))
	if err != nil {
		t.Fatalf("Sinar's take: %v", err)
	}

	otRestock(t, f.svc, otSinar, opKaosUngu, 1, 5000, []*inventoryv1.RestockPlacement{{PlacementId: f.rakC, Quantity: 1}})

	f.orders.orders[9306] = inventory_v1.FoundOrder{
		ID: 9306, TeamID: otSinar, WarehouseID: otWarehouse, Status: "lost", Lost: true,
		TakeTransactionID: sinar.Msg.GetTransactionId(),
	}

	c := rnServer(t, f.svc, rnAs(opAni, otWarehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF))

	found := func(product uint64, n int64) error {
		_, err := c.founds.FoundRequestCreate(context.Background(), connect.NewRequest(&inventoryv1.FoundRequestCreateRequest{
			TeamId: otWarehouse, ProductId: product, RackId: f.rakC, Quantity: n, Note: "the courier brought it back",
			OrderId: 9306,
		}))

		return err
	}

	err = found(opKaosUngu, 1)
	wantCode(t, err, connect.CodeFailedPrecondition, "a product the take never drew")
	wantCase(t, err, "order_found_not_taken")
	rnSays(t, err, fmt.Sprintf("product %d is not in order #9306's take", opKaosUngu))

	if got := refusalOf(t, err).GetOrderFoundNotTaken(); got.GetProductId() != opKaosUngu || got.GetProductName() != "Kaos Ungu" {
		t.Fatalf("order_found_not_taken = %v, want Kaos Ungu (%d)", got, opKaosUngu)
	}

	err = found(otKaosPolos, 3)
	wantCode(t, err, connect.CodeFailedPrecondition, "more than the take drew")
	wantCase(t, err, "order_found_more_than_taken")

	if got := refusalOf(t, err).GetOrderFoundMoreThanTaken(); got.GetProductId() != otKaosPolos ||
		got.GetProductName() != "Kaos Polos" || got.GetTook() != 2 {
		t.Fatalf("order_found_more_than_taken = %v, want Kaos Polos (%d), 2 taken", got, otKaosPolos)
	}
}
