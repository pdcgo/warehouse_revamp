package selling_v1

import (
	"errors"
	"fmt"
	"strings"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// THE MARKETPLACE'S INCOME BREAKDOWN of an order (an-order-carries-its-marketplace-deductions): its subtotal, each line
// it takes or adds and the total. Pushed with the draft (OrderDraftPush), kept by the draft and the order created from
// it, carried by Order Placed. Stored as three columns on each row (selling 00065); the helpers below are its only
// conversions, shared by the draft's and the order's mappers and the event.

// errIncomeNameBlank refuses a deduction whose words are only spaces — trimmed, it would be a line nobody can read.
var errIncomeNameBlank = errors.New("a line of the marketplace's income breakdown has no name")

// incomeBreakdownError is the push's check (an-order-carries-its-marketplace-deductions, *the check*): sub_total + Σ
// amount = total, compared with san_money.Equal and never rounded (the-backend-never-rounds-money), else the breakdown —
// and with it the WHOLE push — is refused, its words naming the three figures. nil = none sent, or it adds up.
func incomeBreakdownError(b *sellingv1.OrderIncomeBreakdown) error {
	if b == nil {
		return nil
	}

	sum := 0.0

	for _, d := range b.GetDeductions() {
		if strings.TrimSpace(d.GetName()) == "" {
			return errIncomeNameBlank
		}

		sum += d.GetAmount()
	}

	if san_money.Equal(b.GetSubTotal()+sum, b.GetTotal()) {
		return nil
	}

	return fmt.Errorf("the marketplace's income breakdown does not add up: its subtotal %s and its deductions %s "+
		"make %s, but its total is %s",
		san_money.Text(b.GetSubTotal()), san_money.Text(sum), san_money.Text(b.GetSubTotal()+sum),
		san_money.Text(b.GetTotal()))
}

// incomeColumns is a pushed breakdown as the row stores it: the subtotal, the total and the lines in the
// marketplace's order, each name and code trimmed. A breakdown with no line stores `[]`, never NULL — the three
// columns are set together (the `_income_breakdown_whole` CHECK).
func incomeColumns(b *sellingv1.OrderIncomeBreakdown) (subTotal, total *float64, lines selling_service_models.IncomeDeductions) {
	sub := b.GetSubTotal()
	tot := b.GetTotal()

	lines = make(selling_service_models.IncomeDeductions, 0, len(b.GetDeductions()))

	for _, d := range b.GetDeductions() {
		lines = append(lines, selling_service_models.IncomeDeduction{
			Name:   strings.TrimSpace(d.GetName()),
			Code:   strings.TrimSpace(d.GetCode()),
			Amount: d.GetAmount(),
		})
	}

	return &sub, &tot, lines
}

// incomeToProto is a row's breakdown as OrderDraft / Order carry it — nil (unset) when the row has none.
func incomeToProto(subTotal, total *float64, lines selling_service_models.IncomeDeductions) *sellingv1.OrderIncomeBreakdown {
	if subTotal == nil || total == nil {
		return nil
	}

	out := &sellingv1.OrderIncomeBreakdown{
		SubTotal:   *subTotal,
		Total:      *total,
		Deductions: make([]*sellingv1.OrderIncomeDeduction, 0, len(lines)),
	}

	for _, d := range lines {
		out.Deductions = append(out.Deductions, &sellingv1.OrderIncomeDeduction{
			Name:   d.Name,
			Code:   d.Code,
			Amount: d.Amount,
		})
	}

	return out
}

// incomeToEvent is an order's breakdown as Order Placed carries it to settlement — nil (unset) when it has none. The
// same figures and the same order of lines as the row.
func incomeToEvent(o *selling_service_models.Order) *eventsv1.OrderPlacedIncome {
	if o.IncomeSubTotal == nil || o.IncomeTotal == nil {
		return nil
	}

	out := &eventsv1.OrderPlacedIncome{
		SubTotal:   *o.IncomeSubTotal,
		Total:      *o.IncomeTotal,
		Deductions: make([]*eventsv1.OrderPlacedIncomeDeduction, 0, len(o.IncomeDeductions)),
	}

	for _, d := range o.IncomeDeductions {
		out.Deductions = append(out.Deductions, &eventsv1.OrderPlacedIncomeDeduction{
			Name:   d.Name,
			Code:   d.Code,
			Amount: d.Amount,
		})
	}

	return out
}
