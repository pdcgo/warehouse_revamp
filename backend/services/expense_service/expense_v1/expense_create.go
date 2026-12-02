package expense_v1

import (
	"context"
	"fmt"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_service_models"
)

// ExpenseCreate records money that went out (#168).
//
// The row says WHO TYPED IT, taken from the caller's identity rather than the request. A client
// supplying its own `created_by` could file somebody else's name against a number that moves profit,
// and the one thing this field exists for is to answer "whose number is this".
//
// PAID FROM (an-expense-must-name-the-account-that-paid): every kind a person types names the account that paid it,
// one of the team's ACTIVE OPERATIONAL accounts — asked of financial_account_service through the composition root,
// before the insert, never under a transaction. Anything else is FailedPrecondition, naming it. After the commit the
// expense is published (ExpenseCreated), and that account is posted — `ads_expense` for ADS, `expense` for the rest.
//
// STOCK_LOSS is outside the rule: inventory records it by an internal call (no validation interceptor), it moves no
// cash, so it is stored with no account — whatever was sent — and never published.
//
// THE TYPE (expense-types-sit-under-groups): every expense a person types names one — InvalidArgument without — and its
// group IS the row's kind (a kind sent beside it must be that group). Prive and Setoran modal may be paid from or into
// ANY of the team's ACTIVE accounts, as Setor / Tarik Modal on the account page; every other type names an active
// OPERATIONAL account — money in goes INTO one (the-expense-types-prototype-is-accepted). The amount stays positive: the
// type says the direction, and the account's listener posts by it (ads_expense · capital · money_in · expense).
// Only inventory's STOCK_LOSS comes with no type.
//
// THE SHOP IS FOR THE MARKETPLACE'S ADS ONLY, AND OPTIONAL THERE (an-expense-names-a-shop-only-for-ads, its 🔄 of
// 2026-11-30 — read per type: Iklan marketplace MAY name one, `shop_id = 0` is an ads expense for no single shop; every
// other type names none, InvalidArgument). A shop it names must be ONE OF THE TEAM'S
// (settlement-and-expense-ask-the-shop-first): asked of the shop before anything is stored — another team's or an
// unknown shop is NotFound, a closed one is taken. Who in the team may spend is not asked again.
//
// A WAREHOUSE RECORDS ITS EXPENSES (a-warehouse-records-its-expenses): Gaji, Operasional and Lainnya — never the Iklan
// group (a warehouse sells nothing and has no shops) and never Prive / Setoran modal (its Setor / Tarik Modal stays on
// its account page). THE ROOT TEAM records a warehouse's types too (the-root-team-manages-its-own-and-every-teams-money,
// its own money): Iklan and the capital pair are a SELLING team's alone (sellingTypesRule). Either refusal is
// InvalidArgument, naming why, asked FIRST — before the shop and the account. Which side the team sits on is
// team_service's answer (TeamSides), asked before the transaction for every typed expense.
//
// ANALYTIC (expense-figures-are-read-from-its-own-records): a typed expense also adds its amount to its day's
// `expense_metric_daily_reports` row — on its own `occurred_at`, for the person who typed it — in the SAME transaction
// (foldMetric), on its team's side (Seller or Warehouse) — the same answer. A STOCK_LOSS adds nothing
// (stock-loss-stays-out-of-analytic-expenses) and asks nothing.
func (s *Service) ExpenseCreate(
	ctx context.Context,
	req *connect.Request[expensev1.ExpenseCreateRequest],
) (*connect.Response[expensev1.ExpenseCreateResponse], error) {
	// The date the cost BELONGS TO. Re-checked here rather than trusted from the pattern: unit tests
	// bypass the validation interceptor, and a pattern cannot tell "2026-02-31" from a real day.
	occurred, err := parseDate(req.Msg.GetOccurredAt())
	if err != nil {
		return nil, costErr(err)
	}

	kind, info, err := kindOfType(req.Msg.GetKind(), req.Msg.GetType())
	if err != nil {
		return nil, costErr(err)
	}

	account := req.Msg.GetFinanceAccountId()

	// Where the team sits — asked BEFORE the transaction, like the account and the shop: a call to another service never
	// holds a pooled connection across its round-trip. It decides what a warehouse may record, and where the expense
	// sits in Analytic. A STOCK_LOSS asks nothing.
	side := SideNeither
	if typedKind(kind) {
		side, err = s.sides.SideOf(ctx, req.Msg.GetTeamId())
		if err != nil {
			return nil, costErr(fmt.Errorf("ask the team's side: %w", err))
		}
	}

	err = sellingTypesRule(info, side)
	if err != nil {
		return nil, costErr(err)
	}

	err = shopRule(info, req.Msg.GetShopId())
	if err != nil {
		return nil, costErr(err)
	}

	err = s.checkShop(ctx, req.Msg.GetTeamId(), req.Msg.GetShopId())
	if err != nil {
		return nil, costErr(err)
	}

	if kind == expensev1.ExpenseKind_EXPENSE_KIND_STOCK_LOSS {
		account = 0
	} else {
		if account == 0 {
			return nil, costErr(errNoAccount)
		}

		// Capital on ANY active account; everything else on an operational one.
		err = s.checkPayingAccount(ctx, req.Msg.GetTeamId(), account, info.capital)
		if err != nil {
			return nil, costErr(err)
		}
	}

	// THE FREEZE POINT, exact (the-backend-never-rounds-money) — a stock loss arrives from inventory priced at a FIFO
	// unit cost, a fraction, and is stored as that fraction. One that is not above 0 (or is not a number at all) is
	// refused: an expense of nothing is not one.
	amount := req.Msg.GetAmount()
	if !san_money.Positive(amount) {
		return nil, costErr(errZeroExpense)
	}

	row := expense_service_models.ExpenseRecord{
		TeamID:           req.Msg.GetTeamId(),
		ShopID:           req.Msg.GetShopId(),
		Kind:             int32(kind),
		Type:             int32(req.Msg.GetType()),
		Amount:           amount,
		OccurredAt:       occurred,
		Note:             req.Msg.GetNote(),
		CreatedBy:        actorFrom(ctx),
		IsOverride:       overrideFrom(ctx),
		FinanceAccountID: account,
	}

	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		err := tx.Create(&row).Error
		if err != nil {
			return err
		}

		// The Analytic report, in the expense's own transaction — the last lock it takes.
		return foldMetric(tx, &row, side)
	})
	if err != nil {
		return nil, costErr(err)
	}

	// AFTER the commit: the paying account hears the money left it.
	if moves(&row) {
		s.publishMoney(ctx, expenseCreatedEvent(&row))
	}

	// A new expense has no adjustments yet: it counts for its own amount.
	return connect.NewResponse(&expensev1.ExpenseCreateResponse{Expense: costToProto(&row, row.Amount)}), nil
}

// kindOfType is the row's kind — the type's group (expense-types-sit-under-groups). A typed expense may send its group
// as `kind` or 0; any other kind is InvalidArgument. With no type, only inventory's STOCK_LOSS (an internal call) passes.
func kindOfType(kind expensev1.ExpenseKind, t expensev1.ExpenseType) (expensev1.ExpenseKind, typeInfo, error) {
	info, found := typeInfoOf(t)
	if !found {
		if t == expensev1.ExpenseType_EXPENSE_TYPE_UNSPECIFIED && kind == expensev1.ExpenseKind_EXPENSE_KIND_STOCK_LOSS {
			return kind, typeInfo{group: kind}, nil
		}

		return 0, typeInfo{}, errNoType
	}

	if kind != expensev1.ExpenseKind_EXPENSE_KIND_UNSPECIFIED && kind != info.group {
		return 0, typeInfo{}, errTypeNotInGroup
	}

	return info.group, info, nil
}

// shopRule is an-expense-names-a-shop-only-for-ads, read per type, as its 🔄 of 2026-11-30 left it: the marketplace's
// ads MAY name the shop they ran for — 0 is an ads expense for no single shop (*Tanpa toko*) — and every other type
// names none. Whether a named shop is the team's is checkShop's. STOCK_LOSS is no exception — inventory never sends a
// shop.
func shopRule(info typeInfo, shopID uint64) error {
	if info.namesShop {
		return nil
	}

	if shopID != 0 {
		return errShopIsForAdsOnly
	}

	return nil
}

// sellingTypesRule is "Iklan and the capital types are a selling team's alone" — a-warehouse-records-its-expenses, widened
// to every team that sells nothing by the-root-team-manages-its-own-and-every-teams-money (the root team's types are a
// warehouse's): a SELLING team records every type; any other team — a warehouse, the root team (head office), a team on
// neither side — records Gaji, Operasional and Lainnya, but no Iklan (it sells nothing and has no shops) and no Prive /
// Setoran modal (its Setor / Tarik Modal stays on its account page — capital-joins-the-types brings only a selling
// team's onto Biaya). A warehouse keeps its own words; any other team is told the rule itself.
func sellingTypesRule(info typeInfo, side TeamSide) error {
	if side == SideSeller {
		return nil
	}

	if info.group == expensev1.ExpenseKind_EXPENSE_KIND_ADS {
		if side == SideWarehouse {
			return errWarehouseRecordsNoAds
		}

		return errOnlySellingRecordsAds
	}

	if info.capital {
		if side == SideWarehouse {
			return errWarehouseCapitalOnTheAccountPage
		}

		return errOnlySellingRecordsCapitalHere
	}

	return nil
}
