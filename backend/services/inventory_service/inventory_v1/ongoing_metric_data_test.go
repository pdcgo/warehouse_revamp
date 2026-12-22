package inventory_v1_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
)

// ONGOING STOCK beyond the acceptance givens (asset_metric_acceptance_test.go): who reads what, every filter, the
// search's ranking and its key-0 rule, and each stretch's edges — a lost box signed for after all (restock and
// transfer), an edited restock, a return's end, a mark that has not arrived, a rolled-back take and the Jakarta day.

// ogDays is the daily ongoing counts of the last `n` days, oldest first, as the caller in ctx reads them for `team`.
func (b *ogBook) ogDays(t *testing.T, ctx context.Context, team uint64, n int) []int64 {
	t.Helper()

	days := make([]string, 0, n)
	for d := n - 1; d >= 0; d-- {
		days = append(days, dayOf(d))
	}

	items := mustRead(t, b.svc, ctx, team, ongoingMetricID, ogDaily, dayKeys(days...), windowOf(days[0], dayOf(0))).
		GetOngoingByDay().GetItems()

	out := make([]int64, 0, n)
	for _, day := range days {
		out = append(out, items[day].GetOngoingCount())
	}

	return out
}

func ogSeller() context.Context {
	return asRole(1, role_basev1.Role_ROLE_SELLING_OWNER)
}

func ogWantDays(t *testing.T, what string, got, want []int64) {
	t.Helper()

	if !slices.Equal(got, want) {
		t.Errorf("%s: the last %d days read %v — want %v", what, len(want), got, want)
	}
}

// ogMatrix is the reader fixture — on the way today:
//
//	R1  Selling 1 → Warehouse 1   10 Product 1 + 5 Product 2, shipping Rp 15.000   Rp 150.000 (lines only)
//	R2  Selling 2 → Warehouse 1    5 of its Product 1                              Rp  50.000
//	T1  Selling 1, Warehouse 1 → Warehouse 2   5 Product 1                         Rp  50.000
//	X1  Selling 1's return heading to Warehouse 2, 2 Product 2                     Rp  20.000
func ogMatrix(t *testing.T) *ogBook {
	t.Helper()

	b := newOgBook(t)
	b.stock(t, ogProduct1, 5)
	b.stock(t, ogProduct2, 2)

	_, err := b.svc.RestockRequestCreate(inventory_ledgers.WithNow(ctxUser(1), daysAgo(1)), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: ogSelling1, WarehouseId: ogWarehouse1, FinanceAccountId: octAccount, ShipmentCost: 15_000,
		Items: octItems([]octLine{{ogProduct1, 10}, {ogProduct2, 5}}),
	}))
	b.must(t, "R1", err)

	b.restock(t, daysAgo(1), ogSelling2, ogWarehouse1, octLine{ogProduct1Of2, 5})
	b.transfer(t, daysAgo(0), 5)
	b.returning(t, 9001, b.take(t, ogProduct2, 2), ogTime(daysAgo(0)), nil)

	return b
}

type ogWant struct {
	transactions, units int64
	// amount nil = UNSET (a warehouse's).
	amount *float64
}

func ogAmount(v float64) *float64 {
	return &v
}

func ogWantRow(t *testing.T, who string, got *inventoryv1.InventoryOngoingMetric, want ogWant) {
	t.Helper()

	imCount(t, who+": ongoing transaction count", got.GetOngoingTransactionCount(), want.transactions)
	imCount(t, who+": ongoing count", got.GetOngoingCount(), want.units)

	switch {
	case want.amount == nil && got.OngoingAmount != nil:
		t.Errorf("%s: ongoing amount %v — want UNSET", who, *got.OngoingAmount)
	case want.amount != nil:
		imMoney(t, who+": ongoing amount", got.OngoingAmount, *want.amount)
	}
}

// WHO READS: every role MetricDataRequest's policy admits reads the counts of its own scope — the seller what it owns,
// the warehouse what heads to it (never the amount), the root team every team's; another team nothing. The headline
// counts R1 once though it has two lines.
func TestOngoingMetric_TheReaderMatrix(t *testing.T) {
	b := ogMatrix(t)

	name := protoreflect.FullName("warehouse.inventory.v1.MetricDataRequest")

	desc, err := protoregistry.GlobalFiles.FindDescriptorByName(name)
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}

	policy := san_auth.PolicyOf(desc.(protoreflect.MessageDescriptor)).GetRoles()

	cases := []struct {
		role role_basev1.Role
		team uint64
		want ogWant
	}{
		{role_basev1.Role_ROLE_ROOT, san_auth.RootTeamID, ogWant{4, 27, ogAmount(270_000)}},
		{role_basev1.Role_ROLE_ADMINISTRATOR, san_auth.RootTeamID, ogWant{4, 27, ogAmount(270_000)}},
		{role_basev1.Role_ROLE_SELLING_OWNER, ogSelling1, ogWant{3, 22, ogAmount(220_000)}},
		{role_basev1.Role_ROLE_SELLING_ADMIN, ogSelling1, ogWant{3, 22, ogAmount(220_000)}},
		{role_basev1.Role_ROLE_SELLING_CS, ogSelling1, ogWant{3, 22, ogAmount(220_000)}},
		{role_basev1.Role_ROLE_SELLING_OWNER, ogSelling2, ogWant{1, 5, ogAmount(50_000)}},
		{role_basev1.Role_ROLE_WAREHOUSE_OWNER, ogWarehouse1, ogWant{2, 20, nil}},
		{role_basev1.Role_ROLE_WAREHOUSE_ADMIN, ogWarehouse1, ogWant{2, 20, nil}},
		{role_basev1.Role_ROLE_WAREHOUSE_STAFF, ogWarehouse1, ogWant{2, 20, nil}},
		{role_basev1.Role_ROLE_WAREHOUSE_OWNER, ogWarehouse2, ogWant{2, 7, nil}},
		{role_basev1.Role_ROLE_SELLING_OWNER, octStranger, ogWant{0, 0, ogAmount(0)}},
	}

	for _, c := range cases {
		if !slices.Contains(policy, c.role) {
			t.Errorf("APP BUG — %s's request_policy refuses %s", name, c.role)
		}

		ctx := asRole(1, c.role)
		who := c.role.String()

		ogWantRow(t, who+" headline", mustRead(t, b.svc, ctx, c.team, ongoingMetricID, ogSummary, nil, ogLastDays()).
			GetOngoingSummary(), c.want)
		ogWantRow(t, who+" today", mustRead(t, b.svc, ctx, c.team, ongoingMetricID, ogDaily, dayKeys(dayOf(0)), ogLastDays()).
			GetOngoingByDay().GetItems()[dayOf(0)], c.want)
	}

	// By product the warehouse's rows carry no amount either, and it may not rank by one.
	for id, row := range mustRead(t, b.svc, asRole(1, role_basev1.Role_ROLE_WAREHOUSE_STAFF), ogWarehouse1, ongoingMetricID,
		ogProduct, ids(ogProduct1.id, ogProduct2.id, ogProduct1Of2.id), ogLastDays()).GetOngoingById().GetItems() {
		if row.OngoingAmount != nil {
			t.Errorf("Warehouse 1's product %d row: amount %v — want UNSET", id, *row.OngoingAmount)
		}
	}

	_, err = searchMetric(b.svc, asRole(1, role_basev1.Role_ROLE_WAREHOUSE_OWNER), ogWarehouse1, ongoingMetricID, ogProduct,
		"ongoing_amount", analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10, ogLastDays())
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("a warehouse ranking by ongoing_amount: %v — want InvalidArgument", err)
	}
}

// EVERY FILTER narrows each kind by its own column: the warehouse it heads to, the seller, the product, the supplier.
func TestOngoingMetric_EachFilterNarrows(t *testing.T) {
	b := ogMatrix(t)
	root := asRole(1, role_basev1.Role_ROLE_ROOT)

	teamFilter := &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_TeamFilter{
		TeamFilter: &analytic_basev1.TeamFilter{TeamId: ogSelling2},
	}}
	productFilter := &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_ProductFilter{
		ProductFilter: &analytic_basev1.ProductFilter{ProductId: ogProduct2.id},
	}}

	for _, c := range []struct {
		what   string
		filter *analytic_basev1.FilterItem
		want   ogWant
	}{
		{"heading to Warehouse 2 (T1, X1)", warehouseFilter(ogWarehouse2), ogWant{2, 7, ogAmount(70_000)}},
		{"Selling 2's (R2)", teamFilter, ogWant{1, 5, ogAmount(50_000)}},
		{"Product 2 (R1's line, X1)", productFilter, ogWant{2, 7, ogAmount(70_000)}},
		{"Supplier 1 (R1's Product 1, R2, T1)", supplierFilter(ogSupplier1), ogWant{3, 20, ogAmount(200_000)}},
	} {
		ogWantRow(t, c.what, mustRead(t, b.svc, root, san_auth.RootTeamID, ongoingMetricID, ogSummary, nil, ogLastDays(), c.filter).
			GetOngoingSummary(), c.want)
	}
}

// THE SEARCH ranks the keys by each field, either way, and never ranks KEY 0 — a restock line naming no supplier —
// which a fill asked for answers zero (the-headline-is-the-sum-of-its-rows); the headline still counts it.
//
//	Supplier 1  R1: 10 Product 1                     1 transaction · 10 units · Rp 100.000
//	Supplier 2  R1: 5 Product 2 · R3: 2 Product 4    2 transactions ·  7 units · Rp 130.000
//	none (0)    R4: 3 Product 3                      1 transaction ·  3 units · Rp 150.000
func TestOngoingMetric_TheSearchRanksEachField(t *testing.T) {
	b := newOgBook(t)

	b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10}, octLine{ogProduct2, 5})
	b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct4, 2})
	b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct3, 3})

	for _, c := range []struct {
		field string
		order analytic_basev1.SortType
		want  []uint64
	}{
		{"ongoing_transaction_count", analytic_basev1.SortType_SORT_TYPE_DESC, []uint64{ogSupplier2, ogSupplier1}},
		{"ongoing_transaction_count", analytic_basev1.SortType_SORT_TYPE_ASC, []uint64{ogSupplier1, ogSupplier2}},
		{"ongoing_count", analytic_basev1.SortType_SORT_TYPE_DESC, []uint64{ogSupplier1, ogSupplier2}},
		{"ongoing_count", analytic_basev1.SortType_SORT_TYPE_ASC, []uint64{ogSupplier2, ogSupplier1}},
		{"ongoing_amount", analytic_basev1.SortType_SORT_TYPE_DESC, []uint64{ogSupplier2, ogSupplier1}},
		{"ongoing_amount", analytic_basev1.SortType_SORT_TYPE_ASC, []uint64{ogSupplier1, ogSupplier2}},
	} {
		res, err := searchMetric(b.svc, ogSeller(), ogSelling1, ongoingMetricID, ogSupply, c.field, c.order, 0, 10, ogLastDays())
		if err != nil {
			t.Fatalf("search by %s %s: %v", c.field, c.order, err)
		}

		if got := res.GetKeys().GetIds().GetIds(); !slices.Equal(got, c.want) || res.GetHasNext() {
			t.Errorf("suppliers by %s %s = %v (has next %v) — want %v, no key 0", c.field, c.order, got, res.GetHasNext(), c.want)
		}
	}

	page, err := searchMetric(b.svc, ogSeller(), ogSelling1, ongoingMetricID, ogSupply, "ongoing_amount",
		analytic_basev1.SortType_SORT_TYPE_DESC, 0, 1, ogLastDays())
	if err != nil || !slices.Equal(page.GetKeys().GetIds().GetIds(), []uint64{ogSupplier2}) || !page.GetHasNext() {
		t.Errorf("a page of 1: %v (has next %v, %v) — want Supplier 2 and another page", page.GetKeys().GetIds().GetIds(),
			page.GetHasNext(), err)
	}

	items := mustRead(t, b.svc, ogSeller(), ogSelling1, ongoingMetricID, ogSupply, ids(0, ogSupplier2), ogLastDays()).
		GetOngoingById().GetItems()
	ogWantRow(t, "asked key 0", items[0], ogWant{0, 0, ogAmount(0)})
	ogWantRow(t, "Supplier 2", items[ogSupplier2], ogWant{2, 7, ogAmount(130_000)})

	ogWantRow(t, "the headline, key 0 included", mustRead(t, b.svc, ogSeller(), ogSelling1, ongoingMetricID, ogSummary, nil,
		ogLastDays()).GetOngoingSummary(), ogWant{3, 20, ogAmount(380_000)})
}

// A LOST BOX SIGNED FOR AFTER ALL is on the way again from the sign until the accept — a second stretch of the same
// restock or transfer, and nothing between the loss and the sign. Raised four days ago, lost three days ago, signed for
// yesterday, accepted today.
func TestOngoingMetric_ALostBoxSignedForIsOnTheWayAgain(t *testing.T) {
	t.Run("restock", func(t *testing.T) {
		b := newOgBook(t)
		r := b.restock(t, daysAgo(4), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.markLost(t, r, daysAgo(3))
		b.arrive(t, r, daysAgo(1))

		ogWantDays(t, "before the accept", b.ogDays(t, ogSeller(), ogSelling1, 5), []int64{10, 0, 0, 10, 10})

		b.accept(t, r, daysAgo(0))
		ogWantDays(t, "accepted today", b.ogDays(t, ogSeller(), ogSelling1, 5), []int64{10, 0, 0, 10, 0})
	})

	t.Run("transfer", func(t *testing.T) {
		b := newOgBook(t)
		b.stock(t, ogProduct1, 5)

		tr := b.transfer(t, daysAgo(4), 5)
		b.transferLost(t, tr, daysAgo(3))
		b.transferArrive(t, tr, daysAgo(1))

		ogWantDays(t, "before the accept", b.ogDays(t, ogSeller(), ogSelling1, 5), []int64{5, 0, 0, 5, 5})

		b.transferAccept(t, tr, daysAgo(0))
		ogWantDays(t, "accepted today", b.ogDays(t, ogSeller(), ogSelling1, 5), []int64{5, 0, 0, 5, 0})
	})
}

// ⚠ AN EDITED ONGOING RESTOCK: a past day reads it as it stands now — 10 Product 1 into Warehouse 1 raised three days
// ago, edited yesterday to 8 into Warehouse 2: three days ago reads 8, under Warehouse 2.
func TestOngoingMetric_AnEditedRestockReadsAsItStandsNow(t *testing.T) {
	b := newOgBook(t)
	r := b.restock(t, daysAgo(3), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})

	_, err := b.svc.RestockRequestUpdate(inventory_ledgers.WithNow(ctxUser(1), daysAgo(1)), connect.NewRequest(&inventoryv1.RestockRequestUpdateRequest{
		TeamId: ogSelling1, RequestId: r.GetId(), WarehouseId: ogWarehouse2, FinanceAccountId: octAccount,
		Items: octItems([]octLine{{ogProduct1, 8}}),
	}))
	b.must(t, "edit to 8 into Warehouse 2 yesterday", err)

	ogWantDays(t, "the edited restock", b.ogDays(t, ogSeller(), ogSelling1, 4), []int64{8, 8, 8, 8})

	items := mustRead(t, b.svc, ogSeller(), ogSelling1, ongoingMetricID, ogHouse, ids(ogWarehouse1, ogWarehouse2),
		windowOf(dayOf(4), dayOf(3))).GetOngoingById().GetItems()
	imCount(t, "three days ago, Warehouse 1", items[ogWarehouse1].GetOngoingCount(), 0)
	imCount(t, "three days ago, Warehouse 2 — where it heads now", items[ogWarehouse2].GetOngoingCount(), 8)
}

// A RETURN is on the way from its mark until its end; a row whose mark has not arrived counts nowhere, ended or not;
// a take rolled back before the mark nets to nothing — no units, no transaction.
func TestOngoingMetric_AReturnsStretch(t *testing.T) {
	t.Run("ended yesterday", func(t *testing.T) {
		b := newOgBook(t)
		b.stock(t, ogProduct2, 2)
		b.returning(t, 9001, b.take(t, ogProduct2, 2), ogTime(daysAgo(3)), ogTime(daysAgo(1)))

		ogWantDays(t, "marked three days ago, ended yesterday", b.ogDays(t, ogSeller(), ogSelling1, 4), []int64{2, 2, 0, 0})
	})

	t.Run("the mark has not arrived", func(t *testing.T) {
		b := newOgBook(t)
		b.stock(t, ogProduct2, 4)
		b.returning(t, 9001, b.take(t, ogProduct2, 2), nil, nil)
		b.returning(t, 9002, b.take(t, ogProduct2, 2), nil, ogTime(daysAgo(1)))

		ogWantDays(t, "no mark", b.ogDays(t, ogSeller(), ogSelling1, 4), []int64{0, 0, 0, 0})
	})

	t.Run("a rolled-back take", func(t *testing.T) {
		b := newOgBook(t)
		b.stock(t, ogProduct2, 2)
		take := b.take(t, ogProduct2, 2)

		_, err := b.svc.OrderTransactionRelease(ctxUser(8), connect.NewRequest(&inventoryv1.OrderTransactionReleaseRequest{
			TeamId: ogSelling1, IdempotencyKey: "og-order-1",
		}))
		b.must(t, "release the take", err)

		b.returning(t, 9001, take, ogTime(daysAgo(0)), nil)

		ogWantRow(t, "a rolled-back take", b.today(t, role_basev1.Role_ROLE_SELLING_OWNER), ogWant{0, 0, ogAmount(0)})
	})
}

// THE EDGE IS A JAKARTA DAY: a restock accepted at 00:30 on a Monday (Jakarta) — still Sunday in UTC — was on the way
// at the end of the Sunday before, so that week reads it.
func TestOngoingMetric_TheEdgeIsAJakartaDay(t *testing.T) {
	monday := ogMonday(3)
	week := monday.AddDate(0, 0, -7).Format("2006-01-02")

	b := newOgBook(t)
	r := b.restock(t, monday.AddDate(0, 0, -5), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
	b.accept(t, r, time.Date(monday.Year(), monday.Month(), monday.Day(), 0, 30, 0, 0, metricWIB))

	items := mustRead(t, b.svc, ogSeller(), ogSelling1, ongoingMetricID, ogWeekly, dayKeys(week),
		windowOf(week, monday.AddDate(0, 0, -1).Format("2006-01-02"))).GetOngoingByDay().GetItems()
	imCount(t, "the week before the Monday 00:30 accept", items[week].GetOngoingCount(), 10)
}

// A TIME GROUP EQUALS EACH DAY'S HEADLINE: the running sum a time group reads (readOngoing) gives, every day, what the
// headline's single-edge rule gives for a window ending that day — over every kind of stretch, ended or not, and a
// return whose end arrived dated before its mark (counted nowhere by either).
func TestOngoingMetric_ATimeGroupEqualsEachDaysHeadline(t *testing.T) {
	b := newOgBook(t)
	b.stock(t, ogProduct1, 20)
	b.stock(t, ogProduct2, 10)

	b.restock(t, daysAgo(9), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10}, octLine{ogProduct2, 4})

	accepted := b.restock(t, daysAgo(8), ogSelling1, ogWarehouse1, octLine{ogProduct1, 3})
	b.accept(t, accepted, daysAgo(5))

	cancelled := b.restock(t, daysAgo(7), ogSelling1, ogWarehouse2, octLine{ogProduct2, 2})
	b.cancel(t, cancelled, daysAgo(6))

	lost := b.restock(t, daysAgo(6), ogSelling1, ogWarehouse1, octLine{ogProduct1, 5})
	b.markLost(t, lost, daysAgo(4))

	found := b.restock(t, daysAgo(9), ogSelling1, ogWarehouse1, octLine{ogProduct2, 6})
	b.markLost(t, found, daysAgo(7))
	b.arrive(t, found, daysAgo(3))
	b.accept(t, found, daysAgo(1))

	b.transfer(t, daysAgo(6), 3)

	sent := b.transfer(t, daysAgo(8), 4)
	b.transferAccept(t, sent, daysAgo(2))

	strayed := b.transfer(t, daysAgo(9), 2)
	b.transferLost(t, strayed, daysAgo(7))
	b.transferArrive(t, strayed, daysAgo(4))

	b.returning(t, 9001, b.take(t, ogProduct2, 2), ogTime(daysAgo(8)), ogTime(daysAgo(3)))
	b.returning(t, 9002, b.take(t, ogProduct2, 1), ogTime(daysAgo(5)), nil)
	b.returning(t, 9003, b.take(t, ogProduct2, 1), nil, nil)
	b.returning(t, 9004, b.take(t, ogProduct2, 1), ogTime(daysAgo(2)), ogTime(daysAgo(4)))

	days := make([]string, 0, 11)
	for d := 10; d >= 0; d-- {
		days = append(days, dayOf(d))
	}

	series := mustRead(t, b.svc, ogSeller(), ogSelling1, ongoingMetricID, ogDaily, dayKeys(days...), windowOf(days[0], dayOf(0))).
		GetOngoingByDay().GetItems()

	busy := 0

	for _, day := range days {
		head := mustRead(t, b.svc, ogSeller(), ogSelling1, ongoingMetricID, ogSummary, nil, windowOf(day, day)).GetOngoingSummary()
		ogWantRow(t, day, series[day], ogWant{head.GetOngoingTransactionCount(), head.GetOngoingCount(), head.OngoingAmount})

		if head.GetOngoingTransactionCount() > 0 {
			busy++
		}
	}

	if busy < 9 {
		t.Errorf("only %d of the 11 days have something on the way — the fixture compares too little", busy)
	}
}
