package inventory_v1_test

import (
	"context"
	"math"
	"testing"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A CREATED BATCH (docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch, backlog #560 phase A):
// the selling team's Owner and up create a restock of its own kind — no paying account, no parcel, each line's typed
// unit price — created at arrived, moving no money and writing nothing on Analytic's Restock. Its edit and cancel are
// the Owner's and up's; Tandai Tiba, give up as lost and a resolution refuse it. The lists carry its kind; the selling
// list's statistics count it but leave its money out.

const (
	cbTeam      uint64 = 2
	cbWarehouse uint64 = 5
	cbOwner     uint64 = 41
	cbAdmin     uint64 = 42
	cbCS        uint64 = 43
	cbStaff     uint64 = 44
	cbAccount   uint64 = 7
	cbSupplier  uint64 = 31
)

// cbDime is Celana's unit price, a VARIABLE: 0.1 × 3 as a Go constant is exactly 0.3, while the server multiplies at run
// time and stores 0.30000000000000004 — the figure the test must expect.
var cbDime = 0.1

var (
	cbKind    = inventoryv1.RestockKind_RESTOCK_KIND_CREATE_BATCH
	cbRestock = inventoryv1.RestockKind_RESTOCK_KIND_RESTOCK
)

func cbOwnerCtx() context.Context { return ctxAs(cbOwner, cbTeam, role_basev1.Role_ROLE_SELLING_OWNER) }
func cbAdminCtx() context.Context { return ctxAs(cbAdmin, cbTeam, role_basev1.Role_ROLE_SELLING_ADMIN) }
func cbCSCtx() context.Context    { return ctxAs(cbCS, cbTeam, role_basev1.Role_ROLE_SELLING_CS) }

// cbRootCtx is Root in through the root-team bypass, as the access interceptor leaves it: a person, the request scoped
// to the selling team, and no role there.
func cbRootCtx() context.Context { return ctxAs(ovRoot, cbTeam, role_basev1.Role_ROLE_UNSPECIFIED) }

// cbStaffCtx is the receiving warehouse's staff, scoped to the warehouse.
func cbStaffCtx() context.Context {
	return ctxAs(cbStaff, cbWarehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF)
}

func cbService(t *testing.T) (*gorm.DB, *inventory_v1.Service, *sentEvents) {
	t.Helper()

	db := san_testdb.DB(t)
	sent := &sentEvents{}
	svc := inventory_v1.NewService(db, nil, nil, fakeSuppliers{cbSupplier: true}, sent.send, nil, nil, nil, nil, nil)

	return db, svc, sent
}

// cbLines are a created batch's two lines as the Owner types them: a count and a UNIT price each — Kaos from a supplier
// at 12.500 (its `total` sent anyway, to prove it is not read), Celana at 0,1 (a price whose total is not exact in
// binary, to prove the price is stored as typed and never worked back from the total).
func cbLines() []*inventoryv1.RestockRequestItem {
	return []*inventoryv1.RestockRequestItem{
		{ProductId: 100, ProductCode: "SKU-KAOS", Name: "Kaos", Count: 3, PriceUnit: 12500, Total: 999, SupplierId: cbSupplier},
		{ProductId: 200, ProductCode: "SKU-CELANA", Name: "Celana", Count: 3, PriceUnit: 0.1},
	}
}

func cbCreate(ctx context.Context, svc *inventory_v1.Service, lines ...*inventoryv1.RestockRequestItem) (*inventoryv1.RestockRequest, error) {
	if len(lines) == 0 {
		lines = cbLines()
	}

	res, err := svc.RestockRequestCreate(ctx, connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: cbTeam, WarehouseId: cbWarehouse, Kind: cbKind, Items: lines, Note: "stok awal di gudang",
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetRequest(), nil
}

func cbMustCreate(t *testing.T, svc *inventory_v1.Service) *inventoryv1.RestockRequest {
	t.Helper()

	rr, err := cbCreate(cbOwnerCtx(), svc)
	if err != nil {
		t.Fatalf("the Owner's created batch: %v", err)
	}

	return rr
}

// cbRaiseRestock raises a plain restock as the selling Admin — a paying account, a resi, a total per line.
func cbRaiseRestock(t *testing.T, svc *inventory_v1.Service, receipt string) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := svc.RestockRequestCreate(cbAdminCtx(), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: cbTeam, WarehouseId: cbWarehouse, FinanceAccountId: cbAccount, Receipt: receipt, ShipmentCost: 20000,
		Items: []*inventoryv1.RestockRequestItem{
			{ProductId: 100, ProductCode: "SKU-KAOS", Name: "Kaos", Count: 10, Total: 100000},
		},
	}))
	if err != nil {
		t.Fatalf("restock: %v", err)
	}

	return res.Msg.GetRequest()
}

// cbMetricRows is every row Analytic's Restock is written from — the door's daily report and the metric's
// transactions (restock_metric_fold.go) — in this test's transaction.
func cbMetricRows(t *testing.T, db *gorm.DB) int64 {
	t.Helper()

	var n int64

	err := db.
		Raw(`SELECT (SELECT COUNT(*) FROM inventory_door_daily_reports) + (SELECT COUNT(*) FROM inventory_metric_transactions)`).
		Scan(&n).
		Error
	if err != nil {
		t.Fatalf("count the metric rows: %v", err)
	}

	return n
}

func cbTrail(t *testing.T, db *gorm.DB, id uint64) []inventory_service_models.RestockLog {
	t.Helper()

	var logs []inventory_service_models.RestockLog

	err := db.
		Where("restock_id = ?", id).
		Order("created_at, id").
		Find(&logs).
		Error
	if err != nil {
		t.Fatalf("read the trail: %v", err)
	}

	return logs
}

// THE OWNER CREATES IT: kind CREATE_BATCH, at ARRIVED by the creator at the create's instant, no account, each line's
// unit price as typed and its total worked out from it, the restock's subtotal and total the lines' — and no money
// event, nothing on Analytic's Restock, one trail row, to arrived. The note is the timeline's first, and the
// products become visible to the warehouse, as on a restock. A plain restock in the same test still announces its money
// and writes its facts, so neither check is vacuous.
func TestCreateBatch_TheOwnerCreatesItAtArrivedWithNoMoney(t *testing.T) {
	db, svc, sent := cbService(t)

	before := cbMetricRows(t, db)
	rr := cbMustCreate(t, svc)

	if rr.GetKind() != cbKind || rr.GetStatus() != statusArrived {
		t.Fatalf("kind %v status %v, want CREATE_BATCH at ARRIVED", rr.GetKind(), rr.GetStatus())
	}

	if rr.GetFinanceAccountId() != 0 || rr.GetReceipt() != "" || rr.GetShipmentId() != 0 || rr.GetShipmentCost() != 0 {
		t.Fatalf("account %d resi %q courier %d shipping %v, want none", rr.GetFinanceAccountId(), rr.GetReceipt(),
			rr.GetShipmentId(), rr.GetShipmentCost())
	}

	if rr.GetCreatedByUserId() != cbOwner || rr.GetArrivedByUserId() != cbOwner || rr.GetArrivedAtUnix() != rr.GetCreatedAtUnix() {
		t.Fatalf("created by %d, arrived by %d at %d (created %d), want the Owner at the create's instant",
			rr.GetCreatedByUserId(), rr.GetArrivedByUserId(), rr.GetArrivedAtUnix(), rr.GetCreatedAtUnix())
	}

	detail := arrDetailOf(t, svc, cbOwnerCtx(), rr.GetId())
	lines := detail.GetItems()

	if len(lines) != 2 || lines[0].GetPriceUnit() != 12500 || lines[0].GetTotal() != 37500 ||
		lines[1].GetPriceUnit() != 0.1 || lines[1].GetTotal() != cbDime*3 {
		t.Fatalf("lines %v, want 12500 × 3 = 37500 and 0.1 × 3 — the unit price as typed, the total from it", lines)
	}

	if want := 37500 + cbDime*3; detail.GetSubtotal() != want || detail.GetTotal() != want {
		t.Fatalf("subtotal %v total %v, want %v", detail.GetSubtotal(), detail.GetTotal(), want)
	}

	trail := cbTrail(t, db, rr.GetId())
	if len(trail) != 1 || trail[0].FromStatus != "" || trail[0].ToStatus != "arrived" || trail[0].Description != "created" ||
		trail[0].ActorUserID != cbOwner {
		t.Fatalf("trail %+v, want one row '' → arrived, created, by the Owner", trail)
	}

	if len(sent.events) != 0 {
		t.Fatalf("%d events after the create, want none — a created batch moves no money", len(sent.events))
	}

	if after := cbMetricRows(t, db); after != before {
		t.Fatalf("metric rows %d → %d, want none written — a created batch stays out of Analytic's Restock", before, after)
	}

	var linked int64

	err := db.
		Raw(`SELECT COUNT(*) FROM warehouse_products WHERE warehouse_id = ? AND owner_team_id = ? AND product_id IN (100, 200)`,
			cbWarehouse, cbTeam).
		Scan(&linked).
		Error
	if err != nil || linked != 2 {
		t.Fatalf("warehouse links %d (%v), want both products visible to the warehouse", linked, err)
	}

	// The plain restock beside it: money announced, facts written.
	restock := cbRaiseRestock(t, svc, "RESI-CB-1")

	if restock.GetKind() != cbRestock || len(sent.events) != 1 || cbMetricRows(t, db) == before {
		t.Fatalf("restock kind %v, %d events, metric rows unchanged %v — want RESTOCK, its money event and its facts",
			restock.GetKind(), len(sent.events), cbMetricRows(t, db) == before)
	}
}

// arrDetailOf is the restock's Detail as `ctx` reads it from the selling team.
func arrDetailOf(t *testing.T, svc *inventory_v1.Service, ctx context.Context, id uint64) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := svc.RestockRequestDetail(ctx, connect.NewRequest(&inventoryv1.RestockRequestDetailRequest{
		TeamId: cbTeam, RequestId: id,
	}))
	if err != nil {
		t.Fatalf("detail: %v", err)
	}

	return res.Msg.GetRequest()
}

// WHO MAY CREATE IT: the selling Owner, and Root from outside the team (an override, stamped on its trail). The selling
// Admin and CS, the warehouse's staff and an unscoped call are refused — PermissionDenied, create_batch_owner_only —
// while the same Admin and CS still raise a plain restock (the policy is narrowed for the kind only).
func TestCreateBatch_WhoMayCreateIt(t *testing.T) {
	db, svc, _ := cbService(t)

	for _, c := range []struct {
		name     string
		ctx      context.Context
		override bool
	}{
		{"the selling Owner", cbOwnerCtx(), false},
		{"Root outside the team", cbRootCtx(), true},
	} {
		rr, err := cbCreate(c.ctx, svc)
		if err != nil {
			t.Fatalf("%s: %v, want created", c.name, err)
		}

		trail := cbTrail(t, db, rr.GetId())
		if len(trail) != 1 || trail[0].IsOverride != c.override {
			t.Fatalf("%s: trail %+v, want one row, override %v", c.name, trail, c.override)
		}
	}

	for _, c := range []struct {
		name string
		ctx  context.Context
	}{
		{"the selling Admin", cbAdminCtx()},
		{"the selling CS", cbCSCtx()},
		{"the warehouse's staff", ctxAs(cbStaff, cbTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF)},
		{"an unscoped call", ctxUser(cbOwner)},
	} {
		_, err := cbCreate(c.ctx, svc)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Fatalf("%s: %v, want PermissionDenied", c.name, err)
		}

		wantCase(t, err, "create_batch_owner_only")
	}

	// The narrowing is the kind's: the Admin and the CS still raise a restock.
	cbRaiseRestock(t, svc, "RESI-CB-ADMIN")

	_, err := svc.RestockRequestCreate(cbCSCtx(), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: cbTeam, WarehouseId: cbWarehouse, FinanceAccountId: cbAccount,
		Items: []*inventoryv1.RestockRequestItem{{ProductId: 100, ProductCode: "SKU-KAOS", Name: "Kaos", Count: 1, Total: 10}},
	}))
	if err != nil {
		t.Fatalf("the CS's restock: %v, want created", err)
	}
}

// THE PROTO'S RULES: a restock names its account (the refusal it always had — InvalidArgument at the interceptor); a
// created batch names none, and no resi, label photo, courier, shipping or Order ID — each refused when sent. A line's
// unit price is ≥ 0 and finite.
func TestCreateBatch_ProtoRules(t *testing.T) {
	line := func(price float64) []*inventoryv1.RestockRequestItem {
		return []*inventoryv1.RestockRequestItem{{ProductId: 100, ProductCode: "K", Name: "Kaos", Count: 1, PriceUnit: price}}
	}

	batch := func(mutate func(*inventoryv1.RestockRequestCreateRequest)) *inventoryv1.RestockRequestCreateRequest {
		req := &inventoryv1.RestockRequestCreateRequest{TeamId: cbTeam, WarehouseId: cbWarehouse, Kind: cbKind, Items: line(12500)}
		mutate(req)

		return req
	}

	accepted := map[string]*inventoryv1.RestockRequestCreateRequest{
		"a created batch":                 batch(func(*inventoryv1.RestockRequestCreateRequest) {}),
		"a created batch at price 0":      batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.Items = line(0) }),
		"a restock naming its account":    {TeamId: cbTeam, WarehouseId: cbWarehouse, FinanceAccountId: cbAccount, Items: line(0)},
		"a RESTOCK-kind one with account": {TeamId: cbTeam, WarehouseId: cbWarehouse, Kind: cbRestock, FinanceAccountId: cbAccount, Items: line(0)},
	}

	for name, req := range accepted {
		err := protovalidate.Validate(req)
		if err != nil {
			t.Fatalf("%s: %v, want valid", name, err)
		}
	}

	refused := map[string]*inventoryv1.RestockRequestCreateRequest{
		"a restock with no account":          {TeamId: cbTeam, WarehouseId: cbWarehouse, Items: line(0)},
		"a RESTOCK-kind one with no account": {TeamId: cbTeam, WarehouseId: cbWarehouse, Kind: cbRestock, Items: line(0)},
		"a created batch naming an account":  batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.FinanceAccountId = cbAccount }),
		"a created batch with a resi":        batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.Receipt = "RESI-1" }),
		"a created batch with a label":       batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.ReceiptFile = "doc-1" }),
		"a created batch with a courier":     batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.ShipmentId = 3 }),
		"a created batch with shipping":      batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.ShipmentCost = 5000 }),
		"a created batch with an Order ID":   batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.InvoiceRefId = "INV-1" }),
		"a negative unit price":              batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.Items = line(-1) }),
		"a unit price that is not a number":  batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.Items = line(math.NaN()) }),
		"an unknown kind":                    batch(func(r *inventoryv1.RestockRequestCreateRequest) { r.Kind = 9 }),
	}

	for name, req := range refused {
		err := protovalidate.Validate(req)
		if err == nil {
			t.Fatalf("%s: valid, want refused", name)
		}
	}
}

// THE OWNER EDITS ITS LINES while it waits for Terima — the arrived path: a stored line's count and unit price, a line
// added; the price stays as typed, the totals follow, the trail's edit row says what changed — and no money event and
// nothing on Analytic's Restock. The Admin and the CS are refused (create_batch_owner_only), a parcel field sent is
// refused (the arrived path's lines-only rule), and an edit after the cancel is created_batch_not_open.
func TestCreateBatch_TheOwnerEditsItsLines(t *testing.T) {
	db, svc, sent := cbService(t)

	rr := cbMustCreate(t, svc)
	before := cbMetricRows(t, db)

	edit := func(ctx context.Context, mutate func(*inventoryv1.RestockRequestUpdateRequest)) (*inventoryv1.RestockRequest, error) {
		req := &inventoryv1.RestockRequestUpdateRequest{
			TeamId: cbTeam, RequestId: rr.GetId(), WarehouseId: cbWarehouse,
			Items: []*inventoryv1.RestockRequestItem{
				{ProductId: 100, ProductCode: "SKU-KAOS", Name: "Kaos", Count: 4, PriceUnit: 13000, SupplierId: cbSupplier},
				{ProductId: 200, ProductCode: "SKU-CELANA", Name: "Celana", Count: 3, PriceUnit: 0.1},
				{ProductId: 300, ProductCode: "SKU-TOPI", Name: "Topi", Count: 2, PriceUnit: 7000},
			},
		}
		mutate(req)

		res, err := svc.RestockRequestUpdate(ctx, connect.NewRequest(req))
		if err != nil {
			return nil, err
		}

		return res.Msg.GetRequest(), nil
	}

	for _, c := range []struct {
		name string
		ctx  context.Context
	}{
		{"the selling Admin", cbAdminCtx()},
		{"the selling CS", cbCSCtx()},
	} {
		_, err := edit(c.ctx, func(*inventoryv1.RestockRequestUpdateRequest) {})
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Fatalf("%s's edit: %v, want PermissionDenied", c.name, err)
		}

		wantCase(t, err, "create_batch_owner_only")
	}

	_, err := edit(cbOwnerCtx(), func(r *inventoryv1.RestockRequestUpdateRequest) { r.Receipt = "RESI-LATE" })
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("a resi on a created batch's edit: %v, want FailedPrecondition", err)
	}

	wantCase(t, err, "restock_arrived_lines_only")

	edited, err := edit(cbOwnerCtx(), func(*inventoryv1.RestockRequestUpdateRequest) {})
	if err != nil {
		t.Fatalf("the Owner's edit: %v", err)
	}

	if edited.GetKind() != cbKind || edited.GetStatus() != statusArrived {
		t.Fatalf("after the edit kind %v status %v, want CREATE_BATCH at ARRIVED", edited.GetKind(), edited.GetStatus())
	}

	lines := arrDetailOf(t, svc, cbOwnerCtx(), rr.GetId()).GetItems()
	want := map[uint64][2]float64{100: {13000, 52000}, 200: {0.1, cbDime * 3}, 300: {7000, 14000}}

	if len(lines) != 3 {
		t.Fatalf("%d lines, want 3", len(lines))
	}

	for _, l := range lines {
		if w := want[l.GetProductId()]; l.GetPriceUnit() != w[0] || l.GetTotal() != w[1] {
			t.Fatalf("line %d: %v × %d = %v, want %v and %v", l.GetProductId(), l.GetPriceUnit(), l.GetCount(), l.GetTotal(), w[0], w[1])
		}
	}

	if want := 52000 + cbDime*3 + 14000; edited.GetSubtotal() != want || edited.GetTotal() != want {
		t.Fatalf("subtotal %v total %v, want %v", edited.GetSubtotal(), edited.GetTotal(), want)
	}

	var changes []inventory_service_models.RestockLogChange

	err = db.
		Joins("JOIN restock_logs l ON l.id = restock_log_changes.restock_log_id").
		Where("l.restock_id = ?", rr.GetId()).
		Order("restock_log_changes.id").
		Find(&changes).
		Error
	if err != nil {
		t.Fatalf("read the edit's changes: %v", err)
	}

	got := map[string]string{}
	for _, c := range changes {
		got[c.Field+"/"+itoa(c.ProductID)] = c.BeforeValue + "→" + c.AfterValue
	}

	if got["line_total/100"] != "37500→52000" || got["line_count/100"] != "3→4" || got["line_added/300"] != "→2" {
		t.Fatalf("the edit's changes %v, want Kaos 3→4 and 37500→52000, Topi added", got)
	}

	if _, moved := got["line_total/200"]; moved {
		t.Fatalf("the edit's changes %v name Celana's total, which did not change", got)
	}

	if len(sent.events) != 0 || cbMetricRows(t, db) != before {
		t.Fatalf("%d events, metric rows %d → %d, want none — a created batch's edit moves no money and no Analytic",
			len(sent.events), before, cbMetricRows(t, db))
	}

	_, err = svc.RestockRequestCancel(cbOwnerCtx(), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
		TeamId: cbTeam, RequestId: rr.GetId(),
	}))
	if err != nil {
		t.Fatalf("cancel: %v", err)
	}

	_, err = edit(cbOwnerCtx(), func(*inventoryv1.RestockRequestUpdateRequest) {})
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("an edit after the cancel: %v, want FailedPrecondition", err)
	}

	wantCase(t, err, "created_batch_not_open")
}

// THE OWNER CANCELS IT while it waits for Terima (at arrived — where a restock no longer cancels): cancelled, no money
// event whatever `money_returned` says, the trail says "cancelled" with no money word, nothing on Analytic's Restock.
// Root from outside may too. The Admin and the CS are refused; a second cancel is created_batch_not_open.
func TestCreateBatch_TheOwnerCancelsIt(t *testing.T) {
	db, svc, sent := cbService(t)

	cancel := func(ctx context.Context, id uint64) (*inventoryv1.RestockRequest, error) {
		res, err := svc.RestockRequestCancel(ctx, connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
			TeamId: cbTeam, RequestId: id, MoneyReturned: true,
		}))
		if err != nil {
			return nil, err
		}

		return res.Msg.GetRequest(), nil
	}

	rr := cbMustCreate(t, svc)
	before := cbMetricRows(t, db)

	for _, c := range []struct {
		name string
		ctx  context.Context
	}{
		{"the selling Admin", cbAdminCtx()},
		{"the selling CS", cbCSCtx()},
	} {
		_, err := cancel(c.ctx, rr.GetId())
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Fatalf("%s's cancel: %v, want PermissionDenied", c.name, err)
		}

		wantCase(t, err, "create_batch_owner_only")
	}

	cancelled, err := cancel(cbOwnerCtx(), rr.GetId())
	if err != nil {
		t.Fatalf("the Owner's cancel: %v", err)
	}

	if cancelled.GetStatus() != inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_CANCELLED ||
		cancelled.GetCancelledByUserId() != cbOwner {
		t.Fatalf("status %v by %d, want CANCELLED by the Owner", cancelled.GetStatus(), cancelled.GetCancelledByUserId())
	}

	trail := cbTrail(t, db, rr.GetId())
	last := trail[len(trail)-1]

	if last.FromStatus != "arrived" || last.ToStatus != "cancelled" || last.Description != "cancelled" {
		t.Fatalf("the cancel's trail row %+v, want arrived → cancelled, \"cancelled\" with no money word", last)
	}

	if len(sent.events) != 0 || cbMetricRows(t, db) != before {
		t.Fatalf("%d events, metric rows %d → %d, want none — nothing was paid, nothing comes back", len(sent.events),
			before, cbMetricRows(t, db))
	}

	_, err = cancel(cbOwnerCtx(), rr.GetId())
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("a second cancel: %v, want FailedPrecondition", err)
	}

	wantCase(t, err, "created_batch_not_open")

	// Root from outside the team cancels one too.
	other := cbMustCreate(t, svc)

	_, err = cancel(cbRootCtx(), other.GetId())
	if err != nil {
		t.Fatalf("Root's cancel: %v", err)
	}

	// A restock's cancel is as it was: ongoing only, its money word, its event.
	restock := cbRaiseRestock(t, svc, "RESI-CB-CANCEL")
	events := len(sent.events)

	_, err = cancel(cbAdminCtx(), restock.GetId())
	if err != nil {
		t.Fatalf("the restock's cancel: %v", err)
	}

	trail = cbTrail(t, db, restock.GetId())
	if trail[len(trail)-1].Description != "cancelled — money returned" || len(sent.events) != events+1 {
		t.Fatalf("the restock's cancel row %q, %d new events, want its money word and its event",
			trail[len(trail)-1].Description, len(sent.events)-events)
	}
}

// A CREATED BATCH HAS NO PARCEL: the warehouse's Tandai Tiba, the Owner's give up as lost and a resolution all refuse
// it — FailedPrecondition, restock_is_created_batch — and write nothing.
func TestCreateBatch_ParcelActsAreRefused(t *testing.T) {
	db, svc, _ := cbService(t)

	rr := cbMustCreate(t, svc)

	_, err := svc.RestockRequestArrive(cbStaffCtx(), connect.NewRequest(&inventoryv1.RestockRequestArriveRequest{
		TeamId: cbWarehouse, RequestId: rr.GetId(),
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("the warehouse's Tandai Tiba: %v, want FailedPrecondition", err)
	}

	wantCase(t, err, "restock_is_created_batch")

	_, err = svc.RestockRequestMarkLost(cbOwnerCtx(), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{
		TeamId: cbTeam, RequestId: rr.GetId(),
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("the Owner's give up as lost: %v, want FailedPrecondition", err)
	}

	wantCase(t, err, "restock_is_created_batch")

	_, err = svc.RestockResolutionCreate(cbOwnerCtx(), connect.NewRequest(&inventoryv1.RestockResolutionCreateRequest{
		TeamId: cbTeam, RestockId: rr.GetId(), Type: inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_REFUND,
		RefundAmount: 1000, FinanceAccountId: cbAccount, IdempotencyKey: "cb-refund-1",
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("a refund: %v, want FailedPrecondition", err)
	}

	wantCase(t, err, "restock_is_created_batch")

	if trail := cbTrail(t, db, rr.GetId()); len(trail) != 1 {
		t.Fatalf("trail %+v, want the create's row alone — every refusal wrote nothing", trail)
	}
}

// THE READS CARRY THE KIND: both sides' lists and Detail say CREATE_BATCH for the created batch and RESTOCK for the
// restock; the warehouse's inbound headline counts it as a restock row (no filter change).
func TestCreateBatch_ReadsCarryTheKind(t *testing.T) {
	_, svc, _ := cbService(t)

	inbound := func() *inventoryv1.RestockInboundPreview {
		res, err := svc.RestockInboundStat(cbStaffCtx(), connect.NewRequest(&inventoryv1.RestockInboundStatRequest{
			TeamId: cbWarehouse,
		}))
		if err != nil {
			t.Fatalf("inbound stat: %v", err)
		}

		return res.Msg.GetPreview()
	}

	restock := cbRaiseRestock(t, svc, "RESI-CB-READ")
	headline := inbound()

	batch := cbMustCreate(t, svc)

	for _, side := range []uint64{cbTeam, cbWarehouse} {
		res, err := svc.RestockRequestList(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestListRequest{
			TeamId: side, Page: page1(),
		}))
		if err != nil {
			t.Fatalf("list as %d: %v", side, err)
		}

		kinds := map[uint64]inventoryv1.RestockKind{}
		for _, item := range res.Msg.GetItems() {
			for id, r := range item.GetRestockRequest().GetMapData() {
				kinds[id] = r.GetKind()
			}
		}

		if kinds[restock.GetId()] != cbRestock || kinds[batch.GetId()] != cbKind {
			t.Fatalf("list as %d: kinds %v, want restock %d RESTOCK and batch %d CREATE_BATCH", side, kinds,
				restock.GetId(), batch.GetId())
		}
	}

	if got := arrDetailOf(t, svc, cbOwnerCtx(), batch.GetId()).GetKind(); got != cbKind {
		t.Fatalf("detail kind %v, want CREATE_BATCH", got)
	}

	if got := arrDetailOf(t, svc, cbOwnerCtx(), restock.GetId()).GetKind(); got != cbRestock {
		t.Fatalf("the restock's detail kind %v, want RESTOCK", got)
	}

	after := inbound()
	if after.GetRestockCount() != headline.GetRestockCount()+1 || after.GetUnitCount() != headline.GetUnitCount()+6 {
		t.Fatalf("inbound %d restocks %d units → %d / %d, want the created batch's row and its 6 units added",
			headline.GetRestockCount(), headline.GetUnitCount(), after.GetRestockCount(), after.GetUnitCount())
	}
}

// THE SELLING LIST'S STATISTICS (⚠ the spec's reading): a created batch adds to its pile's COUNT and PIECES, never to
// the money — goods, shipping, charge, value and the per-account rows are the restocks' alone, exactly what they were
// before the created batches came.
func TestCreateBatch_SellingStatCountsButNoMoney(t *testing.T) {
	_, svc, _ := cbService(t)

	stat := func() *inventoryv1.RestockSellingStatResponse {
		res, err := svc.RestockSellingStat(cbOwnerCtx(), connect.NewRequest(&inventoryv1.RestockSellingStatRequest{
			TeamId: cbTeam,
		}))
		if err != nil {
			t.Fatalf("selling stat: %v", err)
		}

		return res.Msg
	}

	// A mixed seed: an ongoing restock, an arrived one, a cancelled one.
	cbRaiseRestock(t, svc, "RESI-CB-S1")

	arrived := cbRaiseRestock(t, svc, "RESI-CB-S2")

	_, err := arrSign(svc, cbWarehouse, arrived.GetId())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	gone := cbRaiseRestock(t, svc, "RESI-CB-S3")

	_, err = svc.RestockRequestCancel(cbAdminCtx(), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
		TeamId: cbTeam, RequestId: gone.GetId(),
	}))
	if err != nil {
		t.Fatalf("cancel the restock: %v", err)
	}

	restocksOnly := stat()

	// Two created batches at arrived, one cancelled.
	cbMustCreate(t, svc)
	cbMustCreate(t, svc)

	cancelled := cbMustCreate(t, svc)

	_, err = svc.RestockRequestCancel(cbOwnerCtx(), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
		TeamId: cbTeam, RequestId: cancelled.GetId(),
	}))
	if err != nil {
		t.Fatalf("cancel the created batch: %v", err)
	}

	mixed := stat()

	// The money is the restocks' alone, row for row.
	if len(mixed.GetByAccount()) != len(restocksOnly.GetByAccount()) {
		t.Fatalf("account rows %v, want the restocks' %v", mixed.GetByAccount(), restocksOnly.GetByAccount())
	}

	for i, a := range mixed.GetByAccount() {
		if a.GetFinanceAccountId() == 0 || a.GetValue() != restocksOnly.GetByAccount()[i].GetValue() ||
			a.GetRestockCount() != restocksOnly.GetByAccount()[i].GetRestockCount() {
			t.Fatalf("account row %v, want %v — no created batch in Rincian", a, restocksOnly.GetByAccount()[i])
		}
	}

	m, r := mixed.GetTotal(), restocksOnly.GetTotal()

	if m.GetGoodsValue() != r.GetGoodsValue() || m.GetShipmentCost() != r.GetShipmentCost() ||
		m.GetCourierCharge() != r.GetCourierCharge() || m.GetValue() != r.GetValue() {
		t.Fatalf("total money %v, want the restocks' %v", m, r)
	}

	// The counts and pieces take every created batch: 3 more restocks, 3 × 6 more pieces.
	if m.GetRestockCount() != r.GetRestockCount()+3 || m.GetUnitCount() != r.GetUnitCount()+18 {
		t.Fatalf("total %d restocks %d pieces, want %d and %d", m.GetRestockCount(), m.GetUnitCount(),
			r.GetRestockCount()+3, r.GetUnitCount()+18)
	}

	piles := func(s *inventoryv1.RestockSellingStatResponse) map[inventoryv1.RestockRequestStatus]*inventoryv1.RestockSellingPile {
		out := map[inventoryv1.RestockRequestStatus]*inventoryv1.RestockSellingPile{}
		for _, p := range s.GetByStatus() {
			out[p.GetStatus()] = p
		}

		return out
	}

	mp, rp := piles(mixed), piles(restocksOnly)
	arrivedPile := inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ARRIVED
	cancelledPile := inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_CANCELLED

	if mp[arrivedPile].GetRestockCount() != rp[arrivedPile].GetRestockCount()+2 ||
		mp[arrivedPile].GetValue() != rp[arrivedPile].GetValue() ||
		mp[cancelledPile].GetRestockCount() != rp[cancelledPile].GetRestockCount()+1 ||
		mp[cancelledPile].GetValue() != rp[cancelledPile].GetValue() {
		t.Fatalf("piles arrived %v cancelled %v, want the restocks' %v %v with 2 and 1 more counted and no more money",
			mp[arrivedPile], mp[cancelledPile], rp[arrivedPile], rp[cancelledPile])
	}
}

// THE SCHEMA KEEPS A CREATED BATCH FREE OF MONEY AND PARCEL (00076): a write around the API that gives one an account,
// a resi, a courier, shipping, an Order ID or a courier's charge is refused by the table itself, as is an unknown kind;
// a restock carrying all of them, and a row written with no kind (a restock, by the default), are kept.
func TestCreateBatch_TheSchemaKeepsItFreeOfMoney(t *testing.T) {
	db := san_testdb.DB(t)

	insert := func(r inventory_service_models.Restock) error {
		return db.Transaction(func(tx *gorm.DB) error {
			return tx.Create(&r).Error
		})
	}

	base := func(kind string) inventory_service_models.Restock {
		return inventory_service_models.Restock{TeamID: cbTeam, WarehouseID: cbWarehouse, Status: "arrived", Kind: kind}
	}

	for name, mutate := range map[string]func(*inventory_service_models.Restock){
		"an account":           func(r *inventory_service_models.Restock) { r.FinanceAccountID = cbAccount },
		"a resi":               func(r *inventory_service_models.Restock) { r.Receipt = "RESI-SCHEMA" },
		"a label photo":        func(r *inventory_service_models.Restock) { r.ReceiptFile = "doc-1" },
		"a courier":            func(r *inventory_service_models.Restock) { r.ShipmentID = 3 },
		"shipping":             func(r *inventory_service_models.Restock) { r.ShipmentCost = 5000 },
		"an Order ID":          func(r *inventory_service_models.Restock) { r.InvoiceRefID = "INV-SCHEMA" },
		"a courier's charge":   func(r *inventory_service_models.Restock) { r.WarehouseAdditionalCost = 9000 },
		"a courier slip":       func(r *inventory_service_models.Restock) { r.WarehouseAdditionalCostFile = "doc-2" },
		"a payment-type story": func(r *inventory_service_models.Restock) { r.PaymentType = "shopee_pay" },
	} {
		row := base("create_batch")
		mutate(&row)

		if insert(row) == nil {
			t.Fatalf("a created batch with %s was kept, want the CHECK to refuse it", name)
		}
	}

	if insert(base("opening_stock")) == nil {
		t.Fatalf("an unknown kind was kept, want refused")
	}

	err := insert(base("create_batch"))
	if err != nil {
		t.Fatalf("a bare created batch: %v", err)
	}

	full := base("restock")
	full.FinanceAccountID, full.Receipt, full.ShipmentID, full.ShipmentCost, full.WarehouseAdditionalCost = cbAccount, "RESI-OK", 3, 5000, 9000

	err = insert(full)
	if err != nil {
		t.Fatalf("a restock with its money and parcel: %v", err)
	}

	unnamed := base("")

	err = insert(unnamed)
	if err != nil {
		t.Fatalf("a row naming no kind: %v", err)
	}

	var kind string

	err = db.
		Raw(`SELECT kind FROM restocks WHERE team_id = ? ORDER BY id DESC LIMIT 1`, cbTeam).
		Scan(&kind).
		Error
	if err != nil || kind != "restock" {
		t.Fatalf("the unnamed row's kind %q (%v), want restock by the default", kind, err)
	}
}

// A CREATED BATCH TAKES NO RETURN ROW FROM A RESHIP EITHER (the spec's resolutions row): CustomShipmentCreate's
// `resolution` writes the restock's `return` row, and refuses a created batch as RestockResolutionCreate does; a plain
// reship of its broken units, with no row, still goes. The received restock of the reship fixture is turned into a
// created batch the way phase B's Terima will leave one (its money and parcel columns emptied).
func TestCreateBatch_AReshipIsNoReturnRowOfIt(t *testing.T) {
	f := rsStocked(t)

	err := f.db.
		Exec(`UPDATE restocks SET kind = 'create_batch', finance_account_id = 0, payment_type = '', receipt = '',
			receipt_file = '', shipment_id = 0, shipment_cost = 0, invoice_ref_id = '', warehouse_additional_cost = 0,
			warehouse_additional_cost_file = '' WHERE id = ?`, f.restock).
		Error
	if err != nil {
		t.Fatalf("make it a created batch: %v", err)
	}

	req := f.csReship("cb-return", csRestockLine(f.line[csWidget], 2))
	req.Resolution = &inventoryv1.CustomShipmentReturnResolution{Note: "send the crushed ones back"}

	_, err = f.create(req)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("a reship as a created batch's return: %v, want FailedPrecondition", err)
	}

	wantCase(t, err, "restock_is_created_batch")

	plain := f.mustCreate(t, f.csReship("cb-plain", csRestockLine(f.line[csWidget], 2)))
	if plain.GetResolutionId() != 0 {
		t.Fatalf("the plain reship reads resolution %d, want none", plain.GetResolutionId())
	}
}
