package inventory_v1_test

import (
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
)

// WAREHOUSE TRANSFER, READ BACK — the owner's sixteen fields (warehouse-transfer-is-the-owners-sixteen-fields), each
// side on its own day (a-transfer-counts-each-side-on-its-own-day). On the transfer fixture (Melati, Gudang 5 = A →
// Gudang 6 = B; at A Kaos Hitam 2 at 10.000 then 5 at 12.000, Kaos Polos 4 at 5.000):
//
//	T1  4 days ago  created: Kaos Hitam 3 — 2 × 10.000 + 1 × 12.000 = 32.000 leave A
//	    2 days ago  accepted at B: 2 arrived good (the oldest layer, 20.000), 1 missing (the newest, 12.000)
//	T2  3 days ago  created: Kaos Polos 2 = 10.000
//	    yesterday   cancelled — created taken back that day, both sides, its transaction too
//	T3  today       created: Kaos Hitam 1 = 12.000, still on the road
//
//	day        out created (A)   in created (B)    out accepted (A)  in accepted (B)   missing (B)
//	4 ago      3 · 32.000 · 1    3 · 32.000 · 1    —                 —                 —
//	3 ago      2 · 10.000 · 1    2 · 10.000 · 1    —                 —                 —
//	2 ago      —                 —                 2 · 20.000 · 1    2 · 20.000 · 1    1 · 12.000
//	yesterday  -2 · -10.000 · -1 -2 · -10.000 · -1 —                 —                 —
//	today      1 · 12.000 · 1    1 · 12.000 · 1    —                 —                 —
//
// and the goods on the road at each day's end (WarehouseTransferInTransitAsOf — the Neraca's Persediaan, what the
// metric's in transit read before): 3 · 32.000, 5 · 42.000, 2 · 10.000, 0, 1 · 12.000.

func transferBook(t *testing.T) *wtFixture {
	t.Helper()

	f := wtStocked(t)

	create := func(daysBack int, lines ...*inventoryv1.WarehouseTransferLine) *inventoryv1.WarehouseTransfer {
		res, err := f.svc.WarehouseTransferCreate(on(ctxUser(wtSeller), daysBack), connect.NewRequest(&inventoryv1.WarehouseTransferCreateRequest{
			TeamId: otMelati, FromWarehouseId: wtA, ToWarehouseId: wtB, Lines: lines, Note: "rebalance",
		}))
		if err != nil {
			t.Fatalf("create %d days ago: %v", daysBack, err)
		}

		return res.Msg.GetTransfer()
	}

	t1 := create(4, wtLine(wtKaosHitam, 3))
	t2 := create(3, wtLine(wtKaosPolos, 2))

	f.ship(t, t1.GetId())

	_, err := f.svc.WarehouseTransferAccept(on(ctxUser(wtStaffB), 2), connect.NewRequest(&inventoryv1.WarehouseTransferAcceptRequest{
		TeamId: wtB, TransferId: t1.GetId(), Lines: []*inventoryv1.WarehouseTransferCountedLine{
			counted(itemOf(t, t1, wtKaosHitam), 2, 0, f.rakB1),
		},
	}))
	if err != nil {
		t.Fatalf("accept T1 2 days ago: %v", err)
	}

	_, err = f.svc.WarehouseTransferCancel(on(ctxUser(wtSeller), 1), connect.NewRequest(&inventoryv1.WarehouseTransferCancelRequest{
		TeamId: otMelati, TransferId: t2.GetId(),
	}))
	if err != nil {
		t.Fatalf("cancel T2 yesterday: %v", err)
	}

	create(0, wtLine(wtKaosHitam, 1))

	if ledgerMatchesReport(t, f.db) == 0 {
		t.Fatal("the ledger-vs-report check compared nothing")
	}

	return f
}

// transferWant is the sixteen as a test names them: each side's created and accepted (count, amount, transaction),
// then the door's missing and broken.
type transferWant struct {
	outCreated, outCreatedTx, inCreated, inCreatedTx     int64
	outAccepted, outAcceptedTx, inAccepted, inAcceptedTx int64
	missing, broken                                      int64
	outCreatedValue, inCreatedValue                      float64
	outAcceptedValue, inAcceptedValue                    float64
	missingValue, brokenValue                            float64
}

// transferGot is a read row in transferWant's shape (an unset value reads 0 — wantTransferValues checks it is set).
func transferGot(m *inventoryv1.InventoryTransferMetric) transferWant {
	return transferWant{
		outCreated: m.GetSentCount(), outCreatedValue: m.GetSentValue(), outCreatedTx: m.GetSentTransactionCount(),
		inCreated: m.GetInCreatedCount(), inCreatedValue: m.GetInCreatedValue(), inCreatedTx: m.GetInCreatedTransactionCount(),
		outAccepted: m.GetOutAcceptedCount(), outAcceptedValue: m.GetOutAcceptedValue(),
		outAcceptedTx: m.GetOutAcceptedTransactionCount(),
		inAccepted:    m.GetReceivedCount(), inAcceptedValue: m.GetReceivedValue(), inAcceptedTx: m.GetReceivedTransactionCount(),
		missing: m.GetMissingCount(), missingValue: m.GetMissingValue(),
		broken: m.GetBrokenCount(), brokenValue: m.GetBrokenValue(),
	}
}

// sameTransfer compares every field, money to san_money's 4 places.
func sameTransfer(got, want transferWant) bool {
	counts := got.outCreated == want.outCreated && got.outCreatedTx == want.outCreatedTx &&
		got.inCreated == want.inCreated && got.inCreatedTx == want.inCreatedTx &&
		got.outAccepted == want.outAccepted && got.outAcceptedTx == want.outAcceptedTx &&
		got.inAccepted == want.inAccepted && got.inAcceptedTx == want.inAcceptedTx &&
		got.missing == want.missing && got.broken == want.broken

	return counts && san_money.Equal(got.outCreatedValue, want.outCreatedValue) &&
		san_money.Equal(got.inCreatedValue, want.inCreatedValue) &&
		san_money.Equal(got.outAcceptedValue, want.outAcceptedValue) &&
		san_money.Equal(got.inAcceptedValue, want.inAcceptedValue) &&
		san_money.Equal(got.missingValue, want.missingValue) && san_money.Equal(got.brokenValue, want.brokenValue)
}

// wantTransfer checks a seller's (or root's) row: every field as `want`, every amount SET.
func wantTransfer(t *testing.T, what string, got *inventoryv1.InventoryTransferMetric, want transferWant) {
	t.Helper()

	if got.SentValue == nil || got.InCreatedValue == nil || got.OutAcceptedValue == nil || got.ReceivedValue == nil ||
		got.MissingValue == nil || got.BrokenValue == nil {
		t.Fatalf("%s: an amount is unset for a seller — %+v", what, got)
	}

	if g := transferGot(got); !sameTransfer(g, want) {
		t.Fatalf("%s =\n  %+v\nwant\n  %+v", what, g, want)
	}
}

// wantTransferUnits checks a warehouse's row: the counts and transactions as `want`, every amount UNSET.
func wantTransferUnits(t *testing.T, what string, got *inventoryv1.InventoryTransferMetric, want transferWant) {
	t.Helper()

	if got.SentValue != nil || got.InCreatedValue != nil || got.OutAcceptedValue != nil || got.ReceivedValue != nil ||
		got.MissingValue != nil || got.BrokenValue != nil {
		t.Fatalf("%s: a warehouse is given an amount — %+v", what, got)
	}

	g := transferGot(got)
	want.outCreatedValue, want.inCreatedValue, want.outAcceptedValue = 0, 0, 0
	want.inAcceptedValue, want.missingValue, want.brokenValue = 0, 0, 0

	if !sameTransfer(g, want) {
		t.Fatalf("%s =\n  %+v\nwant\n  %+v", what, g, want)
	}
}

// created is a created figure on both sides — grouped by day, product or team, out created equals in created.
func created(units int64, value float64, tx int64) transferWant {
	return transferWant{
		outCreated: units, outCreatedValue: value, outCreatedTx: tx, inCreated: units, inCreatedValue: value, inCreatedTx: tx,
	}
}

func (w transferWant) plus(o transferWant) transferWant {
	return transferWant{
		outCreated: w.outCreated + o.outCreated, outCreatedTx: w.outCreatedTx + o.outCreatedTx,
		inCreated: w.inCreated + o.inCreated, inCreatedTx: w.inCreatedTx + o.inCreatedTx,
		outAccepted: w.outAccepted + o.outAccepted, outAcceptedTx: w.outAcceptedTx + o.outAcceptedTx,
		inAccepted: w.inAccepted + o.inAccepted, inAcceptedTx: w.inAcceptedTx + o.inAcceptedTx,
		missing: w.missing + o.missing, broken: w.broken + o.broken,
		outCreatedValue: w.outCreatedValue + o.outCreatedValue, inCreatedValue: w.inCreatedValue + o.inCreatedValue,
		outAcceptedValue: w.outAcceptedValue + o.outAcceptedValue, inAcceptedValue: w.inAcceptedValue + o.inAcceptedValue,
		missingValue: w.missingValue + o.missingValue, brokenValue: w.brokenValue + o.brokenValue,
	}
}

var (
	transferSeller = asRole(1, role_basev1.Role_ROLE_SELLING_OWNER)

	// T1's accept, 2 days ago: 2 good of 3, 1 missing.
	t1Accepted = transferWant{
		outAccepted: 2, outAcceptedValue: 20_000, outAcceptedTx: 1, inAccepted: 2, inAcceptedValue: 20_000, inAcceptedTx: 1,
		missing: 1, missingValue: 12_000,
	}

	transferDays = map[int]transferWant{
		4: created(3, 32_000, 1),
		3: created(2, 10_000, 1),
		2: t1Accepted,
		1: created(-2, -10_000, -1),
		0: created(1, 12_000, 1),
	}

	// The week: T1 and T3 created (T2 created and taken back — no transaction), T1 accepted.
	transferWeek = created(4, 44_000, 2).plus(t1Accepted)
)

// Every day as the table above: created on the create day and taken back on the cancel day, accepted and the door's
// missing on the accept day — out and in alike, grouped by time.
func TestTransferMetric_EachFieldOnItsOwnDay(t *testing.T) {
	f := transferBook(t)

	days := []string{dayOf(4), dayOf(3), dayOf(2), dayOf(1), dayOf(0)}

	byDay := mustRead(t, f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		dayKeys(days...)).GetTransferByDay().GetItems()

	for back, want := range transferDays {
		wantTransfer(t, dayOf(back), byDay[dayOf(back)], want)
	}

	// The headline: the window's figures, each transfer's transaction once — T2's create and cancel net to none.
	wantTransfer(t, "the week", mustRead(t, f.svc, transferSeller, otMelati, transferMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil).GetTransferSummary(), transferWeek)

	// A window ending 3 days ago: T1 and T2 created, nothing taken back yet.
	wantTransfer(t, "a window ending 3 days ago", mustRead(t, f.svc, transferSeller, otMelati, transferMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, windowOf(dayOf(7), dayOf(3))).GetTransferSummary(),
		created(5, 42_000, 2))

	// A window from yesterday: only the cancel's taking back, and T3.
	wantTransfer(t, "a window from yesterday", mustRead(t, f.svc, transferSeller, otMelati, transferMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, windowOf(dayOf(1), dayOf(0))).GetTransferSummary(),
		created(-1, 2_000, 0))

	// A week's row: its days summed, each transaction once in it.
	weekOf := func(back int) time.Time {
		d := daysAgo(back)
		day := time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, time.UTC)

		return day.AddDate(0, 0, -((int(day.Weekday()) + 6) % 7))
	}

	thisWeek := weekOf(0)
	inWeek := func(back int) bool { return weekOf(back).Equal(thisWeek) }

	var week transferWant

	for back, d := range transferDays {
		if inWeek(back) {
			week = week.plus(d)
		}
	}

	// Each transfer's created marks are summed within the week, then counted by their sign: T2 created and cancelled in
	// the same week counts none, not +1 −1.
	sign := func(n int64) int64 {
		switch {
		case n > 0:
			return 1
		case n < 0:
			return -1
		}

		return 0
	}

	week.outCreatedTx, week.inCreatedTx = 0, 0

	for _, marks := range []map[int]int64{{4: 1}, {3: 1, 1: -1}, {0: 1}} {
		var sum int64

		for back, mark := range marks {
			if inWeek(back) {
				sum += mark
			}
		}

		week.outCreatedTx += sign(sum)
		week.inCreatedTx += sign(sum)
	}

	byWeek := mustRead(t, f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_WEEKLY,
		dayKeys(thisWeek.Format("2006-01-02"))).GetTransferByDay().GetItems()
	wantTransfer(t, "this week", byWeek[thisWeek.Format("2006-01-02")], week)
}

// Out under the sender, in and the door under the receiver: by warehouse each shows its own side; the warehouse filter
// matches either side; by product out equals in.
func TestTransferMetric_EachWarehouseShowsItsOwnSide(t *testing.T) {
	f := transferBook(t)

	sender := transferWant{
		outCreated: 4, outCreatedValue: 44_000, outCreatedTx: 2, outAccepted: 2, outAcceptedValue: 20_000, outAcceptedTx: 1,
	}
	receiver := transferWant{
		inCreated: 4, inCreatedValue: 44_000, inCreatedTx: 2, inAccepted: 2, inAcceptedValue: 20_000, inAcceptedTx: 1,
		missing: 1, missingValue: 12_000,
	}

	byWarehouse := mustRead(t, f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
		ids(wtA, wtB)).GetTransferById().GetItems()
	wantTransfer(t, "A, the sender", byWarehouse[wtA], sender)
	wantTransfer(t, "B, the receiver", byWarehouse[wtB], receiver)

	wantTransfer(t, "filtered to B", mustRead(t, f.svc, transferSeller, otMelati, transferMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, lastWeek(), warehouseFilter(wtB)).GetTransferSummary(), receiver)

	// The product filter: Kaos Hitam carries the week, Kaos Polos was created and taken back.
	for product, want := range map[uint64]transferWant{wtKaosHitam: transferWeek, wtKaosPolos: {}} {
		filter := &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_ProductFilter{
			ProductFilter: &analytic_basev1.ProductFilter{ProductId: product},
		}}
		wantTransfer(t, "filtered to product "+itoa(product), mustRead(t, f.svc, transferSeller, otMelati, transferMetricID,
			analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, lastWeek(), filter).GetTransferSummary(), want)
	}

	byProduct := mustRead(t, f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_PRODUCT,
		ids(wtKaosHitam, wtKaosPolos)).GetTransferById().GetItems()
	wantTransfer(t, "Kaos Hitam", byProduct[wtKaosHitam], transferWeek)
	wantTransfer(t, "Kaos Polos — created and taken back", byProduct[wtKaosPolos], transferWant{})

	byTeam := mustRead(t, f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_TEAM,
		ids(otMelati)).GetTransferById().GetItems()
	wantTransfer(t, "Melati, the goods' owner", byTeam[otMelati], transferWeek)

	search, err := searchMetric(f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		"sent_count", analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10)
	if err != nil {
		t.Fatalf("search: %v", err)
	}

	want := []string{dayOf(4), dayOf(3), dayOf(0), dayOf(2), dayOf(1)}
	if got := search.GetKeys().GetDays().GetDays(); !slices.Equal(got, want) {
		t.Fatalf("days by out created = %v — want %v (2 days ago kept by its accept, yesterday last: -2)", got, want)
	}

	products, err := searchMetric(f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_PRODUCT,
		"received_transaction_count", analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10)
	if err != nil {
		t.Fatalf("search products: %v", err)
	}

	if got := products.GetKeys().GetIds().GetIds(); !slices.Equal(got, []uint64{wtKaosHitam}) {
		t.Fatalf("products = %v — want Kaos Hitam only (Kaos Polos nets to nothing)", got)
	}
}

// WHO READS: each warehouse its own side, counts and transactions only; Melati and root all; another seller nothing. No
// supplier: its filter and its group are refused.
func TestTransferMetric_AWarehouseReadsItsOwnSideInUnits(t *testing.T) {
	f := transferBook(t)

	wantTransferUnits(t, "A, the sender", mustRead(t, f.svc, asRole(1, role_basev1.Role_ROLE_WAREHOUSE_STAFF), wtA,
		transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil).GetTransferSummary(),
		transferWant{outCreated: 4, outCreatedTx: 2, outAccepted: 2, outAcceptedTx: 1})

	wantTransferUnits(t, "B, the receiver", mustRead(t, f.svc, asRole(1, role_basev1.Role_ROLE_WAREHOUSE_OWNER), wtB,
		transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil).GetTransferSummary(),
		transferWant{inCreated: 4, inCreatedTx: 2, inAccepted: 2, inAcceptedTx: 1, missing: 1})

	wantTransfer(t, "root", mustRead(t, f.svc, asRole(1, role_basev1.Role_ROLE_ROOT), 1, transferMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil).GetTransferSummary(), transferWeek)

	wantTransfer(t, "Sinar", mustRead(t, f.svc, asRole(1, role_basev1.Role_ROLE_SELLING_OWNER), otSinar, transferMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil).GetTransferSummary(), transferWant{})

	for _, field := range []string{"sent_value", "in_created_value", "out_accepted_value", "received_value", "missing_value", "broken_value"} {
		_, err := searchMetric(f.svc, asRole(1, role_basev1.Role_ROLE_WAREHOUSE_STAFF), wtB, transferMetricID,
			analytic_basev1.GroupType_GROUP_TYPE_PRODUCT, field, analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10)
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("a warehouse ranking by %s: %v — want InvalidArgument", field, err)
		}
	}

	_, err := readMetric(f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil,
		lastWeek(), supplierFilter(1))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("the supplier filter: %v — want InvalidArgument (Warehouse Transfer has no supplier)", err)
	}

	_, err = searchMetric(f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER,
		"sent_count", analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10)
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("the supplier group: %v — want InvalidArgument", err)
	}

	for _, field := range []string{"in_transit_count", "in_transit_value"} {
		_, err = searchMetric(f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
			field, analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10)
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("a search by %s: %v — want InvalidArgument (in transit left for Ongoing Stock)", field, err)
		}
	}
}

// A TRANSFER OF TWO PRODUCTS is one transaction in each row it touches: once in the headline, under each warehouse and
// on the day; once in EACH product's row. Created and cancelled on one day it counts none.
func TestTransferMetric_ATransferOfTwoProductsIsOneTransactionInEachRow(t *testing.T) {
	f := wtStocked(t)

	tr := f.create(t, wtLine(wtKaosHitam, 2), wtLine(wtKaosPolos, 2))
	f.ship(t, tr.GetId())

	_, err := f.accept(tr.GetId(), 0, "",
		counted(itemOf(t, tr, wtKaosHitam), 2, 0, f.rakB1),
		counted(itemOf(t, tr, wtKaosPolos), 2, 0, f.rakB1))
	if err != nil {
		t.Fatalf("accept: %v", err)
	}

	gone := f.create(t, wtLine(wtKaosHitam, 1), wtLine(wtKaosPolos, 1))

	_, err = f.svc.WarehouseTransferCancel(ctxUser(wtSeller), connect.NewRequest(&inventoryv1.WarehouseTransferCancelRequest{
		TeamId: otMelati, TransferId: gone.GetId(),
	}))
	if err != nil {
		t.Fatalf("cancel: %v", err)
	}

	once := func(what string, m *inventoryv1.InventoryTransferMetric, out, in bool) {
		t.Helper()

		want := func(b bool) int64 {
			if b {
				return 1
			}

			return 0
		}

		if m.GetSentTransactionCount() != want(out) || m.GetOutAcceptedTransactionCount() != want(out) ||
			m.GetInCreatedTransactionCount() != want(in) || m.GetReceivedTransactionCount() != want(in) {
			t.Fatalf("%s: transactions out created %d · out accepted %d · in created %d · in accepted %d — want %d out, %d in",
				what, m.GetSentTransactionCount(), m.GetOutAcceptedTransactionCount(), m.GetInCreatedTransactionCount(),
				m.GetReceivedTransactionCount(), want(out), want(in))
		}
	}

	once("the headline", mustRead(t, f.svc, transferSeller, otMelati, transferMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil).GetTransferSummary(), true, true)

	once("today", mustRead(t, f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		dayKeys(dayOf(0))).GetTransferByDay().GetItems()[dayOf(0)], true, true)

	byWarehouse := mustRead(t, f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
		ids(wtA, wtB)).GetTransferById().GetItems()
	once("A", byWarehouse[wtA], true, false)
	once("B", byWarehouse[wtB], false, true)

	byProduct := mustRead(t, f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_PRODUCT,
		ids(wtKaosHitam, wtKaosPolos)).GetTransferById().GetItems()
	once("Kaos Hitam", byProduct[wtKaosHitam], true, true)
	once("Kaos Polos", byProduct[wtKaosPolos], true, true)

	if got := byProduct[wtKaosHitam].GetSentCount(); got != 2 {
		t.Fatalf("Kaos Hitam out created %d — want 2 (the cancelled transfer's 1 taken back)", got)
	}
}

// inTransitAsOf is WarehouseTransferInTransitAsOf as Melati's owner asks it.
func inTransitAsOf(t *testing.T, f *wtFixture, team uint64, day string) (int64, float64) {
	t.Helper()

	res, err := f.svc.WarehouseTransferInTransitAsOf(transferSeller, connect.NewRequest(&inventoryv1.WarehouseTransferInTransitAsOfRequest{
		TeamId: team, Day: day,
	}))
	if err != nil {
		t.Fatalf("in transit as of %s: %v", day, err)
	}

	return res.Msg.GetInTransitCount(), res.Msg.GetInTransitValue()
}

// THE NERACA'S IN TRANSIT — every day's end as the Transfer metric's in transit read it before the sixteen fields: from
// the create to the day before the accept or the cancel, under the goods' owner only; a day still to come reads today;
// a day not on the calendar is refused.
func TestWarehouseTransferInTransitAsOf_EachDaysEnd(t *testing.T) {
	f := transferBook(t)

	for back, want := range map[int]struct {
		units int64
		value float64
	}{5: {0, 0}, 4: {3, 32_000}, 3: {5, 42_000}, 2: {2, 10_000}, 1: {0, 0}, 0: {1, 12_000}, -3: {1, 12_000}} {
		units, value := inTransitAsOf(t, f, otMelati, dayOf(back))
		if units != want.units || !san_money.Equal(value, want.value) {
			t.Fatalf("%s: in transit %d (Rp %v), want %d (Rp %v)", dayOf(back), units, value, want.units, want.value)
		}
	}

	for _, team := range []uint64{otSinar, wtA, wtB} {
		if units, value := inTransitAsOf(t, f, team, dayOf(0)); units != 0 || value != 0 {
			t.Fatalf("team %d reads %d (Rp %v) on the road — want none: the goods are Melati's", team, units, value)
		}
	}

	_, err := f.svc.WarehouseTransferInTransitAsOf(transferSeller, connect.NewRequest(&inventoryv1.WarehouseTransferInTransitAsOfRequest{
		TeamId: otMelati, Day: "2026-02-31",
	}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("2026-02-31: %v — want InvalidArgument", err)
	}
}

// A box set LOST stays on the Neraca's road (its units are still the transfer's) — though it moves no Warehouse
// Transfer field — until it turns up and is accepted.
func TestWarehouseTransferInTransitAsOf_ALostBoxStaysOnTheRoad(t *testing.T) {
	f := wtStocked(t)

	tr := f.create(t, wtLine(wtKaosHitam, 3))
	f.ship(t, tr.GetId())

	_, err := markTransferLost(f, otMelati, tr.GetId())
	if err != nil {
		t.Fatalf("mark lost: %v", err)
	}

	if units, value := inTransitAsOf(t, f, otMelati, dayOf(0)); units != 3 || !san_money.Equal(value, 32_000) {
		t.Fatalf("lost: in transit %d (Rp %v), want 3 (Rp 32.000)", units, value)
	}

	f.arrive(t, tr.GetId())

	_, err = f.accept(tr.GetId(), 0, "", counted(itemOf(t, tr, wtKaosHitam), 3, 0, f.rakB1))
	if err != nil {
		t.Fatalf("accept: %v", err)
	}

	if units, value := inTransitAsOf(t, f, otMelati, dayOf(0)); units != 0 || value != 0 {
		t.Fatalf("accepted: in transit %d (Rp %v), want none", units, value)
	}

	// The lost box turned up and was accepted: accepted like any other, today.
	wantTransfer(t, "today", mustRead(t, f.svc, transferSeller, otMelati, transferMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil).GetTransferSummary(),
		created(3, 32_000, 1).plus(transferWant{
			outAccepted: 3, outAcceptedValue: 32_000, outAcceptedTx: 1, inAccepted: 3, inAcceptedValue: 32_000, inAcceptedTx: 1,
		}))
}
