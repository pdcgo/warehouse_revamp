package liability_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// THE CREDIT LIMIT'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/balance/credit_limit.md, one test per id
// (TestCreditLimitAcceptance_<id>_…), one subtest per role the given names, from balance_acceptance_seed_test.go's seed
// through the real access interceptor. Its `integration` givens (4, 7, 8, 12 — the selling team's next order) cross into
// selling_service with no event between them, so they live at the composition root:
// backend/cmd/app_development/credit_limit_acceptance_test.go.

// termsOf is a creditor's Terms panel as the role reads it: its rows keyed by the counterparty.
func (w *balWorld) termsOf(t *testing.T, role role_basev1.Role, creditor uint64) map[uint64]*liabilityv1.LiabilityTerms {
	t.Helper()

	res := balMust(t, w, role, w.terms.LiabilityTermsList, &liabilityv1.LiabilityTermsListRequest{
		TeamId: creditor,
		Page:   balPage(),
	})

	return termsRows(res)
}

// creditToward is the debtor's own view of its limit with a creditor (LiabilityCreditByIds — the order form's and the
// debtor's liability page's read), straight on the service.
func (w *balWorld) creditToward(t *testing.T, debtor, creditor uint64) *liabilityv1.LiabilityCredit {
	t.Helper()

	got := creditOf(t, w.svc, debtor, creditor)[creditor]
	if got == nil {
		t.Fatalf("no credit answer for %d toward %d", debtor, creditor)
	}

	return got
}

// 2 — warehouse:owner wants to cap a team's debt (Selling 1, no limit before · limit Rp 100.000), calls
// LiabilityTermsSet → limit recorded in history.
func TestCreditLimitAcceptance_2_LimitRecordedInHistory(t *testing.T) {
	balEachRole(t, balWarehouseOwner, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		balMust(t, w, role, w.terms.LiabilityTermsSet, &liabilityv1.LiabilityTermsSetRequest{
			TeamId:         balWarehouse1,
			CounterpartyId: balSelling1,
			CreditLimit:    balRupiah(100_000),
		})

		selling1 := balSelling1
		res := balMust(t, w, role, w.terms.LiabilityTermsHistoryList, &liabilityv1.LiabilityTermsHistoryListRequest{
			TeamId: balWarehouse1,
			Filter: &liabilityv1.LiabilityTermsHistoryListFilter{CounterpartyId: &selling1},
			Page:   balPage(),
		})

		var changes []*liabilityv1.LiabilityTermsChange
		for _, item := range res.GetItems() {
			for _, id := range res.GetIds() {
				if change := item.GetChange().GetMapData()[id]; change != nil {
					changes = append(changes, change)
				}
			}
		}

		if len(changes) != 1 {
			t.Fatalf("%d changes in Selling 1's limit history, want the one set", len(changes))
		}

		got := changes[0]
		if got.OldCreditLimit != nil || got.NewCreditLimit == nil || got.GetNewCreditLimit() != 100_000 {
			t.Errorf("the change reads %v → %v, want no limit → Rp 100.000", got.OldCreditLimit, got.NewCreditLimit)
		}

		if got.GetActorId() != balPerson(role) || got.GetCounterpartyId() != balSelling1 {
			t.Errorf("the change names actor %d on team %d, want %d on Selling 1", got.GetActorId(),
				got.GetCounterpartyId(), balPerson(role))
		}
	})
}

// 6 — selling:owner and selling:admin want to cap a team's debt (Selling 2 owes us product fee Rp 24.000, no limit
// before · limit Rp 100.000), call LiabilityTermsSet → limit shown on the team.
func TestCreditLimitAcceptance_6_SellingCreditorsLimitShownOnTheTeam(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling2, balSelling1, 24_000, liability_v1.SourceTypeProductFee)

		balMust(t, w, role, w.terms.LiabilityTermsSet, &liabilityv1.LiabilityTermsSetRequest{
			TeamId:         balSelling1,
			CounterpartyId: balSelling2,
			CreditLimit:    balRupiah(100_000),
		})

		row := w.termsOf(t, role, balSelling1)[balSelling2]
		if row == nil || row.CreditLimit == nil || row.GetCreditLimit() != 100_000 {
			t.Fatalf("Selling 2's terms on Selling 1 read %v, want a limit of Rp 100.000", row)
		}

		// …and Selling 2 reads the same limit set on it, beside what it owes.
		credit := w.creditToward(t, balSelling2, balSelling1)
		if credit.CreditLimit == nil || credit.GetCreditLimit() != 100_000 || credit.GetDebt() != 24_000 {
			t.Errorf("Selling 2's view: limit %v, debt %v — want Rp 100.000 and Rp 24.000", credit.CreditLimit,
				credit.GetDebt())
		}
	})
}

// 9 — warehouse:owner wants to cap a team's debt (default limit Rp 100.000 · Selling 1 set to no limit), calls
// LiabilityTermsSet → the team's own limit is used, not the default.
func TestCreditLimitAcceptance_9_TheTeamsOwnNoLimitBeatsTheDefault(t *testing.T) {
	balEachRole(t, balWarehouseOwner, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.limit(t, balWarehouse1, 0, balRupiah(100_000))

		balMust(t, w, role, w.terms.LiabilityTermsSet, &liabilityv1.LiabilityTermsSetRequest{
			TeamId:         balWarehouse1,
			CounterpartyId: balSelling1,
		})

		row, ok := w.termsOf(t, role, balWarehouse1)[balSelling1]
		if !ok || row.CreditLimit != nil {
			t.Fatalf("Selling 1's own row reads %v, want a row of its own with no limit", row)
		}

		if credit := w.creditToward(t, balSelling1, balWarehouse1); credit.CreditLimit != nil {
			t.Errorf("Selling 1 is held to a limit of %v, want none — its own row, not the default's Rp 100.000",
				credit.GetCreditLimit())
		}
	})
}

// 11 — warehouse:owner wants to lift a team's own limit (Selling 1 limit Rp 50.000 · no default), calls
// LiabilityTermsDelete → the team has no limit.
func TestCreditLimitAcceptance_11_RemovedWithNoDefaultLeavesNoLimit(t *testing.T) {
	balEachRole(t, balWarehouseOwner, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.limit(t, balWarehouse1, balSelling1, balRupiah(50_000))

		balMust(t, w, role, w.terms.LiabilityTermsDelete, &liabilityv1.LiabilityTermsDeleteRequest{
			TeamId:         balWarehouse1,
			CounterpartyId: balSelling1,
		})

		if row, ok := w.termsOf(t, role, balWarehouse1)[balSelling1]; ok {
			t.Errorf("Selling 1 still has terms %v after the removal", row)
		}

		if credit := w.creditToward(t, balSelling1, balWarehouse1); credit.CreditLimit != nil {
			t.Errorf("Selling 1 is held to a limit of %v, want none", credit.GetCreditLimit())
		}
	})
}

// 0 (the tester's go_only, draft id 0) — who may set or remove a limit: `warehouse:owner`, `selling:owner` and
// `selling:admin` may; `warehouse:admin` (the-warehouse-admin-equals-the-owner-except-money), `selling:cs` and
// `warehouse:staff` are refused; a team sets only its own rows.
func TestCreditLimitAcceptance_0_WhoMaySetAndRemoveALimit(t *testing.T) {
	cases := []balPolicyCase{
		{role_basev1.Role_ROLE_WAREHOUSE_OWNER, true},
		{role_basev1.Role_ROLE_SELLING_OWNER, true},
		{role_basev1.Role_ROLE_SELLING_ADMIN, true},
		{role_basev1.Role_ROLE_WAREHOUSE_ADMIN, false},
		{role_basev1.Role_ROLE_SELLING_CS, false},
		{role_basev1.Role_ROLE_WAREHOUSE_STAFF, false},
	}

	balAdmits(t, "LiabilityTermsSet", cases,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityTermsSetRequest]) (*connect.Response[liabilityv1.LiabilityTermsSetResponse], error) {
			return w.terms.LiabilityTermsSet
		},
		func(team uint64) *liabilityv1.LiabilityTermsSetRequest {
			return &liabilityv1.LiabilityTermsSetRequest{TeamId: team, CounterpartyId: balSelling2, CreditLimit: balRupiah(100_000)}
		})

	balAdmits(t, "LiabilityTermsDelete", cases,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityTermsDeleteRequest]) (*connect.Response[liabilityv1.LiabilityTermsDeleteResponse], error) {
			return w.terms.LiabilityTermsDelete
		},
		func(team uint64) *liabilityv1.LiabilityTermsDeleteRequest {
			return &liabilityv1.LiabilityTermsDeleteRequest{TeamId: team, CounterpartyId: balSelling2}
		})
}
