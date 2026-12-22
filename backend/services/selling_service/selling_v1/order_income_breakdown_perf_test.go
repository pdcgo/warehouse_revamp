//go:build perfaudit

// Performance audit (the audit-rpc-performance skill) for the marketplace's income breakdown
// (an-order-carries-its-marketplace-deductions, selling 00065): the reads that now carry a jsonb column per row —
// OrderDraftList and OrderList — and the writes that now store it — OrderDraftPush and OrderCreate's draft path (the
// DELETE … RETURNING copy and one UPDATE of the order). ONE process, ONE seed: every read is timed on rows WITHOUT a
// breakdown (an author / a team whose rows hold none — the shape every row had before this slice) against rows where
// 90% carry one of Shopee's nine lines; every write without against with.
//
//	go test -tags perfaudit -count=1 -p 1 -run TestPerf_OrderIncomeBreakdown -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// perfShopeeNine is an order's nine lines as Shopee gives them (the probe #494: the owner's ten top lines less the
// Subtotal Pesanan), signed: shipping and the voucher +, the fees −.
func perfShopeeNine(i int) (float64, selling_service_models.IncomeDeductions, float64) {
	sub := float64(100_000 + i%5_000)
	names := []struct {
		name, code string
		amount     float64
	}{
		{"Estimasi Subtotal Ongkos Kirim", "SHIPPING_SUBTOTAL", 12_000},
		{"Voucher & Subsidi", "VOUCHER_SUBSIDY", 1_500},
		{"Biaya Platform", "PLATFORM_FEES", -8_000.25},
		{"Biaya Gratis Ongkir XTRA", "FSS_FEE", -4_000},
		{"Biaya Layanan", "SERVICE_FEES", -3_250.5},
		{"Biaya Promosi", "PROMOTION_FEES", -1_000},
		{"Biaya Lainnya", "OTHER_FEES", -250},
		{"Pajak", "TAX", -110},
		{"Subtotal Biaya Layanan Tambahan", "VAS_FEES", 0},
	}

	lines := make(selling_service_models.IncomeDeductions, 0, len(names))
	total := sub

	for _, n := range names {
		lines = append(lines, selling_service_models.IncomeDeduction{Name: n.name, Code: n.code, Amount: n.amount})
		total += n.amount
	}

	return sub, lines, total
}

func perfShopeeNineProto() *sellingv1.OrderIncomeBreakdown {
	sub, lines, total := perfShopeeNine(0)

	out := &sellingv1.OrderIncomeBreakdown{SubTotal: sub, Total: total}
	for _, l := range lines {
		out.Deductions = append(out.Deductions, &sellingv1.OrderIncomeDeduction{Name: l.Name, Code: l.Code, Amount: l.Amount})
	}

	return out
}

func TestPerf_OrderIncomeBreakdown(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	at := time.Now().Add(-48 * time.Hour)

	// --- the seed: 50 000 drafts (author 7 none, author 8 with 90% carrying one) and 50 000 orders (team 2 none,
	// team 3 with 90% carrying one) -------------------------------------------------------------------------------------
	drafts := make([]selling_service_models.OrderDraft, 0, 50_000)

	for i := range 50_000 {
		d := selling_service_models.OrderDraft{
			TeamID: 2, AuthorUserID: uint64(7 + i%2), Source: "scraper-app", ExternalID: "SHP-" + strconv.Itoa(i),
			TouchedFields: "[]", PlatformTotal: 135_000, CreatedAt: at, UpdatedAt: at,
		}

		if i%2 == 1 && i%10 != 1 {
			sub, lines, total := perfShopeeNine(i)
			d.IncomeSubTotal, d.IncomeTotal, d.IncomeDeductions = &sub, &total, lines
		}

		drafts = append(drafts, d)
	}

	san_perf.SeedRows(t, db, drafts)

	addresses := make([]selling_service_models.OrderDraftAddress, 0, len(drafts))
	items := make([]selling_service_models.OrderDraftItem, 0, 2*len(drafts))

	for _, d := range drafts {
		addresses = append(addresses, selling_service_models.OrderDraftAddress{
			OrderDraftID: d.ID, CustomerName: "Budi", AddressLine: "Jl. Merdeka 1", CreatedAt: at, UpdatedAt: at,
		})

		for k := range 2 {
			items = append(items, selling_service_models.OrderDraftItem{
				DraftID: d.ID, ExternalSKU: "MP-" + strconv.Itoa(k), ExternalName: "Kaos", Quantity: 1, UnitPrice: 50_000,
			})
		}
	}

	san_perf.SeedRows(t, db, addresses)
	san_perf.SeedRows(t, db, items)

	shop2 := insertShop(t, db, 2, "Toko Dua", "INC-2", "shopee")
	shop3 := insertShop(t, db, 3, "Toko Tiga", "INC-3", "shopee")

	orders := make([]selling_service_models.Order, 0, 50_000)

	for i := range 50_000 {
		o := selling_service_models.Order{
			IdempotencyKey: newOrderKey(), TeamID: uint64(2 + i%2), ShopID: shop2, WarehouseID: testWarehouse,
			Status: "pending", Address: &selling_service_models.OrderAddress{CustomerName: "Budi"},
			GoodsCost: float64(10_000 + i), PlatformTotal: float64(15_000 + i),
			CreatedAt: time.Now().Add(-time.Duration(i%60) * 24 * time.Hour), UpdatedAt: time.Now(),
		}

		if i%2 == 1 {
			o.ShopID = shop3

			if i%10 != 1 {
				sub, lines, total := perfShopeeNine(i)
				o.IncomeSubTotal, o.IncomeTotal, o.IncomeDeductions = &sub, &total, lines
			}
		}

		orders = append(orders, o)
	}

	san_perf.SeedRows(t, db, orders)

	svc := newService(t, db)

	run := func(name string, call func() error) {
		t.Helper()

		err := call()
		if err != nil {
			t.Fatalf("%s warm-up: %v", name, err)
		}

		walls := make([]time.Duration, 0, 7)
		queries := 0

		for range 7 {
			probe.Reset()

			var callErr error

			wall, _ := probe.Measure(func() { callErr = call() })
			if callErr != nil {
				t.Fatalf("%s: %v", name, callErr)
			}

			walls = append(walls, wall)
			queries = probe.Count()
		}

		t.Logf("%-58s MEDIAN wall %v · queries %d", name, san_perf.Median(walls), queries)
	}

	// --- the reads ------------------------------------------------------------------------------------------------------
	draftList := func(author uint64, page, limit uint32) func() error {
		return func() error {
			_, err := svc.OrderDraftList(asUser(author), connect.NewRequest(&sellingv1.OrderDraftListRequest{
				TeamId: 2, Page: &commonv1.CommonPagination{Page: page, Limit: limit},
			}))

			return err
		}
	}

	orderList := func(team uint64, page, limit uint32) func() error {
		return func() error {
			_, err := svc.OrderList(context.Background(), connect.NewRequest(&sellingv1.OrderListRequest{
				TeamId: team, Page: &commonv1.CommonPagination{Page: page, Limit: limit},
			}))

			return err
		}
	}

	for _, pass := range []int{1, 2} {
		t.Logf("--- pass %d (none first, then with) ---", pass)
		run("OrderDraftList · none · page 1 of 20", draftList(7, 1, 20))
		run("OrderDraftList · 90% with · page 1 of 20", draftList(8, 1, 20))
		run("OrderDraftList · none · page 1 of 100", draftList(7, 1, 100))
		run("OrderDraftList · 90% with · page 1 of 100", draftList(8, 1, 100))
		run("OrderList · none · page 1 of 50", orderList(2, 1, 50))
		run("OrderList · 90% with · page 1 of 50", orderList(3, 1, 50))
		run("OrderList · none · page 200 of 50", orderList(2, 200, 50))
		run("OrderList · 90% with · page 200 of 50", orderList(3, 200, 50))
	}

	// The plan of the with-breakdown list pages: the same plan as without (no new predicate) — only the row is wider.
	for _, call := range []func() error{draftList(8, 1, 100), orderList(3, 1, 50)} {
		probe.Reset()

		err := call()
		if err != nil {
			t.Fatal(err)
		}

		for _, q := range probe.Queries() {
			if strings.HasPrefix(q.SQL, "SELECT") && (strings.Contains(q.SQL, `FROM "order_drafts" WHERE`) ||
				strings.Contains(q.SQL, "AS orders")) && !strings.Contains(q.SQL, "count(") {
				san_perf.Explain(t, db, q.SQL)
			}
		}
	}

	// --- the writes -----------------------------------------------------------------------------------------------------
	seq := 0
	pushNew := func(b *sellingv1.OrderIncomeBreakdown) func() error {
		return func() error {
			seq++

			_, err := svc.OrderDraftPush(asUser(draftPusher), connect.NewRequest(incomeScrape(fmt.Sprintf("PERF-NEW-%d", seq), b)))

			return err
		}
	}

	rePush := func(ref string, b *sellingv1.OrderIncomeBreakdown) func() error {
		return func() error {
			_, err := svc.OrderDraftPush(asUser(draftPusher), connect.NewRequest(incomeScrape(ref, b)))

			return err
		}
	}

	createFromDraft := func(b *sellingv1.OrderIncomeBreakdown) func() error {
		return func() error {
			seq++

			draftID := readyIncomeDraft(t, svc, shop2, fmt.Sprintf("PERF-C-%d", seq), b)

			page, err := draftDetail(t, svc, draftPusher, 2, draftID)
			if err != nil {
				return err
			}

			req := &sellingv1.OrderCreateRequest{
				ShipmentChannelId: testShipmentChannel, IdempotencyKey: newOrderKey(),
				TeamId: 2, ShopId: shop2, WarehouseId: testWarehouse, CustomerName: "Budi",
				PlatformCreatedAtUnix: testPlatformDate, PlatformTotal: testPlatformTotal,
				OrderExternalRefId: page.GetExternalId(), Items: mappedItems(page), OrderDraftId: draftID,
			}

			// Only the create is the call under measure: the draft and the page read above are its setup.
			probe.Reset()

			var createErr error

			wall, _ := probe.Measure(func() {
				_, createErr = svc.OrderCreate(asUser(draftPusher), connect.NewRequest(req))
			})

			createWalls = append(createWalls, wall)
			createQueries = probe.Count()

			return createErr
		}
	}

	for _, pass := range []int{1, 2} {
		t.Logf("--- writes, pass %d ---", pass)
		run("OrderDraftPush · new draft · none", pushNew(nil))
		run("OrderDraftPush · new draft · with nine lines", pushNew(perfShopeeNineProto()))
		run("OrderDraftPush · re-push · none", rePush("PERF-RE-NONE", nil))
		run("OrderDraftPush · re-push · with nine lines", rePush("PERF-RE-WITH", perfShopeeNineProto()))

		for _, tc := range []struct {
			name string
			b    *sellingv1.OrderIncomeBreakdown
		}{
			{"OrderCreate from a draft · none", nil},
			{"OrderCreate from a draft · with nine lines", perfShopeeNineProto()},
		} {
			createWalls = createWalls[:0]

			for range 8 {
				err := createFromDraft(tc.b)()
				if err != nil {
					t.Fatalf("%s: %v", tc.name, err)
				}
			}

			// The first is the warm-up.
			t.Logf("%-58s MEDIAN wall %v · queries %d", tc.name, san_perf.Median(createWalls[1:]), createQueries)
		}
	}
}

// The create's own samples, filled by createFromDraft (its setup runs outside the measure).
var (
	createWalls   []time.Duration
	createQueries int
)
