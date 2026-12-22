package selling_v1_test

import (
	"encoding/json"
	"errors"
	"math"
	"os"
	"strings"
	"testing"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"
	"gorm.io/gorm"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// AN ORDER CARRIES ITS MARKETPLACE DEDUCTIONS (settlement/context_decision.md#an-order-carries-its-marketplace-deductions,
// owner, 2026-12-21) — the draft's half: OrderDraftPush takes `income_breakdown` (sub_total, the signed deductions with
// their words and code, total) by PRESENCE — unset keeps the stored one, set writes it whole —, refuses a breakdown that
// does not add up (san_money.Equal), never marks it touched; OrderDraftUpdate does not take it; every draft read
// answers it. Stored in three columns (selling 00065) that are set together or not at all.

// incomeLine is one deduction as the test spells it: words, code, signed amount.
type incomeLine struct {
	name, code string
	amount     float64
}

// shopeeIncome is a fractional, signed breakdown: 100.000 − 8.000,25 + 1.500 − 4.000 = 89.499,75. The first line's
// words and code carry spaces the handler trims.
func shopeeIncome() *sellingv1.OrderIncomeBreakdown {
	return &sellingv1.OrderIncomeBreakdown{
		SubTotal: 100_000,
		Deductions: []*sellingv1.OrderIncomeDeduction{
			{Name: "  Biaya Platform ", Code: " PLATFORM_FEES ", Amount: -8_000.25},
			{Name: "Voucher & Subsidi", Code: "VOUCHER_SUBSIDY", Amount: 1_500},
			{Name: "Biaya Layanan", Code: "SERVICE_FEES", Amount: -4_000},
		},
		Total: 89_499.75,
	}
}

// shopeeLines is shopeeIncome as it must be stored and answered: trimmed, in the marketplace's order, exact.
func shopeeLines() []incomeLine {
	return []incomeLine{
		{"Biaya Platform", "PLATFORM_FEES", -8_000.25},
		{"Voucher & Subsidi", "VOUCHER_SUBSIDY", 1_500},
		{"Biaya Layanan", "SERVICE_FEES", -4_000},
	}
}

// otherIncome is a second, different breakdown — one line with no code, its own subtotal and total.
func otherIncome() *sellingv1.OrderIncomeBreakdown {
	return &sellingv1.OrderIncomeBreakdown{
		SubTotal:   250_000,
		Deductions: []*sellingv1.OrderIncomeDeduction{{Name: "Biaya Lainnya", Amount: -12_345.5}},
		Total:      237_654.5,
	}
}

func otherLines() []incomeLine {
	return []incomeLine{{"Biaya Lainnya", "", -12_345.5}}
}

// incomeScrape is the app's push of ref, with this breakdown (nil = sent without one).
func incomeScrape(ref string, b *sellingv1.OrderIncomeBreakdown) *sellingv1.OrderDraftPushRequest {
	msg := scrape()
	msg.ExternalId = ref
	msg.IncomeBreakdown = b

	return msg
}

// storedIncome reads a row's three columns straight from the table — the lines decoded here, not by the model's Scan —
// so a write that only reached the response fails. has = false when all three are NULL; a half-set row fails the test.
func storedIncome(t *testing.T, db *gorm.DB, table string, id uint64) (has bool, subTotal, total float64, lines []incomeLine) {
	t.Helper()

	var row struct {
		SubTotal *float64
		Total    *float64
		Lines    *string
	}

	err := db.
		Raw("SELECT income_sub_total AS sub_total, income_total AS total, income_deductions::text AS lines FROM "+
			table+" WHERE id = ?", id).
		Scan(&row).
		Error
	if err != nil {
		t.Fatalf("read %s %d's income columns: %v", table, id, err)
	}

	if row.SubTotal == nil && row.Total == nil && row.Lines == nil {
		return false, 0, 0, nil
	}

	if row.SubTotal == nil || row.Total == nil || row.Lines == nil {
		t.Fatalf("%s %d holds half a breakdown: %+v", table, id, row)
	}

	var raw []map[string]any

	err = json.Unmarshal([]byte(*row.Lines), &raw)
	if err != nil {
		t.Fatalf("%s %d's income_deductions %q: %v", table, id, *row.Lines, err)
	}

	lines = []incomeLine{}

	for _, l := range raw {
		name, _ := l["name"].(string)
		code, _ := l["code"].(string)
		amount, _ := l["amount"].(float64)
		lines = append(lines, incomeLine{name, code, amount})
	}

	return true, *row.SubTotal, *row.Total, lines
}

// sameLines compares lines in order — words and codes exactly, amounts by san_money.Equal (never ==).
func sameLines(got, want []incomeLine) bool {
	if len(got) != len(want) {
		return false
	}

	for i := range got {
		if got[i].name != want[i].name || got[i].code != want[i].code || !san_money.Equal(got[i].amount, want[i].amount) {
			return false
		}
	}

	return true
}

// protoLines is an answer's breakdown lines as incomeLines.
func protoLines(b *sellingv1.OrderIncomeBreakdown) []incomeLine {
	lines := []incomeLine{}

	for _, d := range b.GetDeductions() {
		lines = append(lines, incomeLine{d.GetName(), d.GetCode(), d.GetAmount()})
	}

	return lines
}

// wantStored fails unless the row holds exactly this breakdown.
func wantStored(t *testing.T, db *gorm.DB, table string, id uint64, subTotal, total float64, lines []incomeLine) {
	t.Helper()

	has, gotSub, gotTotal, gotLines := storedIncome(t, db, table, id)
	if !has {
		t.Fatalf("%s %d stores no breakdown, want %v / %v / %v", table, id, subTotal, lines, total)
	}

	if !san_money.Equal(gotSub, subTotal) || !san_money.Equal(gotTotal, total) || !sameLines(gotLines, lines) {
		t.Fatalf("%s %d stores %v / %v / %v, want %v / %v / %v", table, id, gotSub, gotLines, gotTotal, subTotal, lines, total)
	}
}

// wantAnswered fails unless an answer's breakdown is exactly this one.
func wantAnswered(t *testing.T, what string, b *sellingv1.OrderIncomeBreakdown, subTotal, total float64, lines []incomeLine) {
	t.Helper()

	if b == nil {
		t.Fatalf("%s answers no income_breakdown, want %v / %v / %v", what, subTotal, lines, total)
	}

	if !san_money.Equal(b.GetSubTotal(), subTotal) || !san_money.Equal(b.GetTotal(), total) || !sameLines(protoLines(b), lines) {
		t.Fatalf("%s answers %v / %v / %v, want %v / %v / %v",
			what, b.GetSubTotal(), protoLines(b), b.GetTotal(), subTotal, lines, total)
	}
}

// A NEW DRAFT keeps the breakdown the app sent: a fractional, signed set round-trips exactly — the subtotal, the total
// and every line's words, code and amount, in the marketplace's order, each name and code trimmed — in the row and in
// the push's answer.
func TestOrderDraftPush_ANewDraftKeepsTheIncomeBreakdown(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	msg := push(t, svc, 7, incomeScrape("SHP-495", shopeeIncome()))
	if !msg.GetCreated() {
		t.Fatal("first push reported created=false")
	}

	id := msg.GetDraft().GetId()

	wantStored(t, db, "order_drafts", id, 100_000, 89_499.75, shopeeLines())
	wantAnswered(t, "the push", msg.GetDraft().GetIncomeBreakdown(), 100_000, 89_499.75, shopeeLines())

	// A draft pushed without one has none — the three columns NULL, the answer unset.
	bare := push(t, svc, 7, incomeScrape("SHP-496", nil))
	if has, _, _, _ := storedIncome(t, db, "order_drafts", bare.GetDraft().GetId()); has {
		t.Fatal("a push without a breakdown stored one")
	}

	if bare.GetDraft().GetIncomeBreakdown() != nil {
		t.Fatalf("a draft without a breakdown answers %v, want it unset", bare.GetDraft().GetIncomeBreakdown())
	}
}

// A BREAKDOWN WITH NO LINE (sub_total = total) is still a breakdown: stored as `[]`, never NULL, and answered set with
// no deduction — not read back as none.
func TestOrderDraftPush_ABreakdownWithNoLineIsStillOne(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	msg := push(t, svc, 7, incomeScrape("SHP-497", &sellingv1.OrderIncomeBreakdown{SubTotal: 50_000, Total: 50_000}))

	wantStored(t, db, "order_drafts", msg.GetDraft().GetId(), 50_000, 50_000, []incomeLine{})

	detail, err := draftDetail(t, svc, 7, 2, msg.GetDraft().GetId())
	if err != nil {
		t.Fatalf("OrderDraftDetail: %v", err)
	}

	wantAnswered(t, "the detail", detail.GetIncomeBreakdown(), 50_000, 50_000, []incomeLine{})
}

// SET REPLACES IT WHOLE: a re-push with another breakdown leaves nothing of the first — not its subtotal, its total, nor
// any of its three lines beside the new one.
func TestOrderDraftPush_ARepushReplacesTheBreakdownWhole(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := push(t, svc, 7, incomeScrape("SHP-495", shopeeIncome())).GetDraft().GetId()

	again := push(t, svc, 7, incomeScrape("SHP-495", otherIncome()))
	if again.GetCreated() || again.GetDraft().GetId() != id {
		t.Fatalf("the re-push answered draft %d (created %t), want %d updated", again.GetDraft().GetId(), again.GetCreated(), id)
	}

	wantStored(t, db, "order_drafts", id, 250_000, 237_654.5, otherLines())
	wantAnswered(t, "the re-push", again.GetDraft().GetIncomeBreakdown(), 250_000, 237_654.5, otherLines())
}

// UNSET KEEPS (the marketplace's presence rule): a re-push without a breakdown leaves the stored one as it is, while the
// other untouched fields still take the app's latest reading.
func TestOrderDraftPush_ARepushWithoutTheBreakdownKeepsIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := push(t, svc, 7, incomeScrape("SHP-495", shopeeIncome())).GetDraft().GetId()

	again := incomeScrape("SHP-495", nil)
	again.CustomerName = "Budi Santoso"

	second := push(t, svc, 7, again)

	wantStored(t, db, "order_drafts", id, 100_000, 89_499.75, shopeeLines())
	wantAnswered(t, "the re-push", second.GetDraft().GetIncomeBreakdown(), 100_000, 89_499.75, shopeeLines())

	if got := second.GetDraft().GetCustomerName(); got != "Budi Santoso" {
		t.Fatalf("customer = %q — the re-push must still update the other untouched fields", got)
	}
}

// NEVER A PERSON'S: OrderDraftUpdate does not take it — a person's edit leaves it as stored —, and neither the push nor
// the edit ever names it in `touched_fields`, so the next push still writes it.
func TestOrderDraftUpdate_LeavesTheIncomeBreakdownAndNeverMarksIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	pushed := push(t, svc, 7, incomeScrape("SHP-495", shopeeIncome())).GetDraft()
	id := pushed.GetId()

	edited := updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{
		TeamId: 2, DraftId: id, CustomerName: str("Budi S"), PlatformTotal: f64(105_000),
	})

	wantStored(t, db, "order_drafts", id, 100_000, 89_499.75, shopeeLines())
	wantAnswered(t, "the edit", edited.GetIncomeBreakdown(), 100_000, 89_499.75, shopeeLines())

	for _, d := range []*sellingv1.OrderDraft{pushed, edited} {
		for _, name := range d.GetTouchedFields() {
			if strings.Contains(name, "income") {
				t.Fatalf("touched = %v — nothing ever marks the income breakdown", d.GetTouchedFields())
			}
		}
	}

	push(t, svc, 7, incomeScrape("SHP-495", otherIncome()))
	wantStored(t, db, "order_drafts", id, 250_000, 237_654.5, otherLines())
}

// A BREAKDOWN THAT DOES NOT ADD UP refuses the WHOLE push — InvalidArgument whose words name the three figures — and
// writes nothing: a first push leaves no draft; a re-push leaves the draft exactly as it was, its other fields too.
func TestOrderDraftPush_ABreakdownThatDoesNotAddUpIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	// 100.000 − 8.000,25 + 1.500 − 4.000 is 89.499,75, not 89.500.
	off := shopeeIncome()
	off.Total = 89_500

	_, err := svc.OrderDraftPush(asUser(7), connect.NewRequest(incomeScrape("SHP-495", off)))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("code = %v (%v), want InvalidArgument", connect.CodeOf(err), err)
	}
	wantRefusal(t, err, "income_unbalanced")

	for _, figure := range []string{"Rp 100.000", "Rp -10.500,25", "Rp 89.499,75", "Rp 89.500"} {
		if !strings.Contains(err.Error(), figure) {
			t.Errorf("the refusal %q does not name %s", err.Error(), figure)
		}
	}

	var drafts int64

	err = db.Model(&selling_service_models.OrderDraft{}).Where("external_id = ?", "SHP-495").Count(&drafts).Error
	if err != nil {
		t.Fatalf("count drafts: %v", err)
	}

	if drafts != 0 {
		t.Fatalf("a refused first push wrote %d draft(s)", drafts)
	}

	// A re-push of an existing draft: refused, and the draft — its breakdown and its buyer — is unchanged.
	id := push(t, svc, 7, incomeScrape("SHP-495", otherIncome())).GetDraft().GetId()

	bad := incomeScrape("SHP-495", off)
	bad.CustomerName = "Someone Else"

	_, err = svc.OrderDraftPush(asUser(7), connect.NewRequest(bad))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("re-push code = %v (%v), want InvalidArgument", connect.CodeOf(err), err)
	}
	wantRefusal(t, err, "income_unbalanced")

	wantStored(t, db, "order_drafts", id, 250_000, 237_654.5, otherLines())

	detail, err := draftDetail(t, svc, 7, 2, id)
	if err != nil {
		t.Fatalf("OrderDraftDetail: %v", err)
	}

	if detail.GetCustomerName() != "Budi" {
		t.Fatalf("customer = %q after a refused re-push, want Budi kept", detail.GetCustomerName())
	}
}

// THE CHECK IS san_money.Equal, never ==: float dust past the 4th place adds up (0,1 + 0,2 is not 0,3 in a double); a
// difference AT the 4th place does not.
func TestOrderDraftPush_TheCheckToleratesFloatDustOnly(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	dust := &sellingv1.OrderIncomeBreakdown{
		SubTotal: 0.1,
		Deductions: []*sellingv1.OrderIncomeDeduction{
			{Name: "Voucher & Subsidi", Code: "VOUCHER_SUBSIDY", Amount: 0.2},
		},
		Total: 0.3,
	}

	push(t, svc, 7, incomeScrape("SHP-495", dust))

	off := &sellingv1.OrderIncomeBreakdown{SubTotal: 100, Total: 100.0002}

	_, err := svc.OrderDraftPush(asUser(7), connect.NewRequest(incomeScrape("SHP-496", off)))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("code = %v, want InvalidArgument for a total 0,0002 off", connect.CodeOf(err))
	}
	wantRefusal(t, err, "income_unbalanced")
}

// A LINE WITH NO WORDS — only spaces, which trimming would store as nothing — is refused like one that does not add up.
func TestOrderDraftPush_RefusesALineOfSpaces(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	b := shopeeIncome()
	b.Deductions[1].Name = "   "

	_, err := svc.OrderDraftPush(asUser(7), connect.NewRequest(incomeScrape("SHP-495", b)))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("code = %v (%v), want InvalidArgument", connect.CodeOf(err), err)
	}
	wantRefusal(t, err, "income_name_blank")
}

// THE REQUEST'S OWN RULES, refused at validation before any handler: a subtotal of 0, a NaN amount, 51 lines, a line
// with no name. The breakdown itself, 50 lines and a line with no code pass.
func TestOrderDraftPush_ValidatesTheIncomeBreakdown(t *testing.T) {
	v, err := protovalidate.New()
	if err != nil {
		t.Fatalf("protovalidate.New: %v", err)
	}

	err = v.Validate(incomeScrape("SHP-495", shopeeIncome()))
	if err != nil {
		t.Fatalf("a good breakdown must pass: %v", err)
	}

	lines := func(n int) []*sellingv1.OrderIncomeDeduction {
		out := make([]*sellingv1.OrderIncomeDeduction, 0, n)
		for range n {
			out = append(out, &sellingv1.OrderIncomeDeduction{Name: "Biaya Lainnya", Amount: -1})
		}

		return out
	}

	fifty := &sellingv1.OrderIncomeBreakdown{SubTotal: 100, Deductions: lines(50), Total: 50}

	err = v.Validate(incomeScrape("SHP-495", fifty))
	if err != nil {
		t.Fatalf("50 lines and a line with no code must pass: %v", err)
	}

	cases := map[string]*sellingv1.OrderIncomeBreakdown{
		"a subtotal of 0": {SubTotal: 0, Total: 0},
		"a NaN amount": {SubTotal: 100, Total: 100, Deductions: []*sellingv1.OrderIncomeDeduction{
			{Name: "Biaya Layanan", Amount: math.NaN()},
		}},
		"51 lines":        {SubTotal: 100, Deductions: lines(51), Total: 49},
		"a line no name":  {SubTotal: 100, Total: 99, Deductions: []*sellingv1.OrderIncomeDeduction{{Amount: -1}}},
		"an infinite sum": {SubTotal: math.Inf(1), Total: math.Inf(1)},
	}

	for name, b := range cases {
		err = v.Validate(incomeScrape("SHP-495", b))
		if err == nil {
			t.Errorf("%s must be refused on a push", name)
		}
	}
}

// EVERY READ CARRIES IT: OrderDraftDetail and the OrderDraftList summary answer the draft's breakdown, exactly; a draft
// with none reads unset on both.
func TestOrderDraftReads_CarryTheIncomeBreakdown(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	with := push(t, svc, 7, incomeScrape("SHP-495", shopeeIncome())).GetDraft().GetId()
	without := push(t, svc, 7, incomeScrape("SHP-496", nil)).GetDraft().GetId()

	detail, err := draftDetail(t, svc, 7, 2, with)
	if err != nil {
		t.Fatalf("OrderDraftDetail: %v", err)
	}

	wantAnswered(t, "the detail", detail.GetIncomeBreakdown(), 100_000, 89_499.75, shopeeLines())

	bare, err := draftDetail(t, svc, 7, 2, without)
	if err != nil {
		t.Fatalf("OrderDraftDetail: %v", err)
	}

	if bare.GetIncomeBreakdown() != nil {
		t.Fatalf("detail of a draft with none answers %v", bare.GetIncomeBreakdown())
	}

	listed := map[uint64]*sellingv1.OrderDraft{}
	for _, row := range draftRows(listDrafts(t, svc, 7, 2, "")) {
		listed[row.GetId()] = row
	}

	if listed[with] == nil || listed[without] == nil {
		t.Fatalf("the list holds %v, want drafts %d and %d", listed, with, without)
	}

	wantAnswered(t, "the list row", listed[with].GetIncomeBreakdown(), 100_000, 89_499.75, shopeeLines())

	if listed[without].GetIncomeBreakdown() != nil {
		t.Fatalf("list row of a draft with none answers %v", listed[without].GetIncomeBreakdown())
	}
}

// THE MIGRATION (selling 00065, its Down then its Up run inside this test's transaction): the Down drops the three
// columns from both tables, the Up brings them back NULL — no backfill — and its CHECK keeps a breakdown whole: a
// subtotal without its total and lines is refused on both tables.
func TestOrderIncomeBreakdownMigration_KeepsABreakdownWhole(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	draft := push(t, svc, 7, incomeScrape("SHP-495", shopeeIncome())).GetDraft().GetId()

	raw, err := os.ReadFile("../db_migrations/00065_order_income_breakdown.sql")
	if err != nil {
		t.Fatalf("the migration: %v", err)
	}

	parts := strings.SplitN(string(raw), "-- +goose Down", 2)
	if len(parts) != 2 {
		t.Fatal("the migration has no Down")
	}

	err = db.Exec(parts[1]).Error
	if err != nil {
		t.Fatalf("run the Down: %v", err)
	}

	if hasDraftColumn(t, db, "income_sub_total") {
		t.Fatal("order_drafts.income_sub_total still there after the Down")
	}

	err = db.Exec(parts[0]).Error
	if err != nil {
		t.Fatalf("run the Up: %v", err)
	}

	if has, _, _, _ := storedIncome(t, db, "order_drafts", draft); has {
		t.Fatal("the Up filled a breakdown in — rows already stored stay NULL")
	}

	order := placeOrder(t, svc, 2, insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee"))

	// Half a breakdown on a stored row — a subtotal alone, or a subtotal and total without lines — is refused by the
	// table's own CHECK, on both tables.
	halves := []string{"income_sub_total = 1", "income_sub_total = 1, income_total = 1"}

	for table, id := range map[string]uint64{"order_drafts": draft, "orders": order} {
		for _, half := range halves {
			db.SavePoint("half")

			err = db.Exec("UPDATE "+table+" SET "+half+" WHERE id = ?", id).Error
			// GORM translates 23514 without the constraint's name; this CHECK is the only one on these columns.
			if !errors.Is(err, gorm.ErrCheckConstraintViolated) {
				t.Errorf("%s %d took %q: %v — want its _income_breakdown_whole CHECK to refuse it", table, id, half, err)
			}

			db.RollbackTo("half")
		}

		err = db.Exec("UPDATE "+table+" SET income_sub_total = 1, income_total = 1, income_deductions = '[]' WHERE id = ?", id).Error
		if err != nil {
			t.Errorf("%s %d refused a whole breakdown: %v", table, id, err)
		}
	}
}

// HARGA JUAL (harga-jual-is-the-subtotal-when-the-order-has-its-deductions) — the model's Sale(), which the Harga jual
// reads use: an order WITH its breakdown sells at its subtotal, one without at what the buyer paid.
func TestOrderSale_IsTheSubtotalWhenTheOrderHasItsBreakdown(t *testing.T) {
	sub := 100_000.0
	total := 89_499.75

	with := selling_service_models.Order{PlatformTotal: 105_000, IncomeSubTotal: &sub, IncomeTotal: &total,
		IncomeDeductions: selling_service_models.IncomeDeductions{}}
	if !san_money.Equal(with.Sale(), 100_000) {
		t.Fatalf("Sale() of an order with its breakdown = %v, want its subtotal 100000", with.Sale())
	}

	without := selling_service_models.Order{PlatformTotal: 105_000}
	if !san_money.Equal(without.Sale(), 105_000) {
		t.Fatalf("Sale() of an order without one = %v, want what the buyer paid 105000", without.Sale())
	}
}
