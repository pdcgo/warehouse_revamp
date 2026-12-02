package liability_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// THE POSITION'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/balance/position.md, one test per id
// (TestPositionAcceptance_<id>_…), one subtest per role the given names, from balance_acceptance_seed_test.go's seed
// through the real access interceptor. "us" is the role's own team: Selling 1 for a selling role, Warehouse 1 for a
// warehouse role.

// pairs is LiabilityPositionList as the role reads it, for its own team.
func (w *balWorld) pairs(t *testing.T, role role_basev1.Role, filter *liabilityv1.LiabilityPositionListFilter) *liabilityv1.LiabilityPositionListResponse {
	t.Helper()

	return balMust(t, w, role, w.reads.LiabilityPositionList, &liabilityv1.LiabilityPositionListRequest{
		TeamId: balTeamOf(role),
		Filter: filter,
		Page:   balPage(),
	})
}

// ledger is LiabilityLogList as the role reads it: its own team's history with `counterparty`.
func (w *balWorld) ledger(t *testing.T, role role_basev1.Role, filter *liabilityv1.LiabilityLogListFilter) (*liabilityv1.LiabilityLogListResponse, []*liabilityv1.LiabilityLog) {
	t.Helper()

	res := balMust(t, w, role, w.reads.LiabilityLogList, &liabilityv1.LiabilityLogListRequest{
		TeamId: balTeamOf(role),
		Filter: filter,
		Page:   balPage(),
	})

	return res, entryRows(res)
}

// counterparties is the pair list's counterparties, in its order.
func counterparties(res *liabilityv1.LiabilityPositionListResponse) []uint64 {
	out := []uint64{}
	for _, p := range positionRows(res) {
		out = append(out, p.GetCounterpartyId())
	}

	return out
}

// rowOf is a counterparty's row on a pair list, or nil.
func rowOf(res *liabilityv1.LiabilityPositionListResponse, counterparty uint64) *liabilityv1.LiabilityPosition {
	for _, p := range positionRows(res) {
		if p.GetCounterpartyId() == counterparty {
			return p
		}
	}

	return nil
}

// feeOwed is the business cause of a debt between two seed teams: a warehouse owes the owning team for stock it broke,
// a selling team owes a warehouse its order fee and another selling team a product fee.
func feeOwed(debtor, creditor uint64) liability_v1.SourceType {
	switch {
	case debtor == balWarehouse1:
		return liability_v1.SourceTypeBrokenGood
	case creditor == balWarehouse1:
		return liability_v1.SourceTypeOrderFee
	}

	return liability_v1.SourceTypeProductFee
}

// sameIDs says two id lists hold the same ids in the same order.
func sameIDs(got, want []uint64) bool {
	if len(got) != len(want) {
		return false
	}

	for i := range got {
		if got[i] != want[i] {
			return false
		}
	}

	return true
}

// 2 — warehouse:owner and warehouse:admin want to see what is owed (owes Selling 1 Rp 300.000 after an overpayment ·
// Selling 2 owes us Rp 100.000), call LiabilityPositionList → total payable Rp 300.000 · total receivable Rp 100.000 ·
// Selling 1 under payable, Selling 2 under receivable.
func TestPositionAcceptance_2_AWarehousesPayableAndReceivable(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.overpaid(t, balSelling1, balWarehouse1, 300_000)
		w.owe(t, balSelling2, balWarehouse1, 100_000, liability_v1.SourceTypeOrderFee)

		res := w.pairs(t, role, &liabilityv1.LiabilityPositionListFilter{UnsettledOnly: true})

		if res.GetTotalPayable() != 300_000 || res.GetTotalReceivable() != 100_000 {
			t.Errorf("totals: payable %v, receivable %v — want Rp 300.000 and Rp 100.000", res.GetTotalPayable(),
				res.GetTotalReceivable())
		}

		if got := rowOf(res, balSelling1).GetBalance(); got != -300_000 {
			t.Errorf("Selling 1's row reads %v, want -300.000 (payable)", got)
		}

		if got := rowOf(res, balSelling2).GetBalance(); got != 100_000 {
			t.Errorf("Selling 2's row reads %v, want +100.000 (receivable)", got)
		}
	})
}

// 4 — the four managers want to see what is owed (Selling 2 owes us Rp 100.000, oldest unsettled entry 30 days old),
// call LiabilityPositionList → the team it belongs to named under it. The tile names the team by the id it carries
// beside the stamp; the screen draws its name.
func TestPositionAcceptance_4_TheOldestTileNamesItsTeam(t *testing.T) {
	balEachRole(t, balFourManagers, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		us := balTeamOf(role)
		w.owe(t, balSelling2, us, 100_000, feeOwed(balSelling2, us))

		monthAgo := time.Now().Add(-30 * 24 * time.Hour)

		err := w.db.Exec(`UPDATE liability_balances SET oldest_unsettled_at = ?
			WHERE (team_id = ? AND counterparty_id = ?) OR (team_id = ? AND counterparty_id = ?)`,
			monthAgo, us, balSelling2, balSelling2, us).Error
		if err != nil {
			t.Fatalf("age the debt: %v", err)
		}

		res := w.pairs(t, role, &liabilityv1.LiabilityPositionListFilter{UnsettledOnly: true})

		if res.GetOldestUnsettledCounterpartyId() != balSelling2 {
			t.Errorf("the oldest tile names team %d, want Selling 2", res.GetOldestUnsettledCounterpartyId())
		}

		if got := res.GetOldestUnsettledAtUnix(); got != monthAgo.Unix() {
			t.Errorf("the oldest tile is stamped %d, want 30 days ago (%d)", got, monthAgo.Unix())
		}
	})
}

// 5 — the four managers want to see what is owed (1 payment of Rp 50.000 from Selling 2 awaiting our confirmation),
// call LiabilityPositionList → awaiting your confirmation 1.
func TestPositionAcceptance_5_AwaitingYourConfirmationOne(t *testing.T) {
	balEachRole(t, balFourManagers, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		us := balTeamOf(role)
		w.owe(t, balSelling2, us, 50_000, feeOwed(balSelling2, us))
		w.recorded(t, balSelling2, us, 50_000)

		res := w.pairs(t, role, &liabilityv1.LiabilityPositionListFilter{UnsettledOnly: true})

		if res.GetAwaitingConfirmation() != 1 {
			t.Errorf("awaiting your confirmation reads %d, want 1", res.GetAwaitingConfirmation())
		}

		if got := rowOf(res, balSelling2).GetAwaitingConfirmation(); got != 1 {
			t.Errorf("Selling 2's row counts %d awaiting, want 1", got)
		}
	})
}

// 7 — warehouse:owner and warehouse:admin want to see what is owed (owes Selling 1 Rp 30.000 after an overpayment ·
// Selling 1 asked us to pay), call LiabilityPositionList → "asks you to pay" on its row.
func TestPositionAcceptance_7_TheWarehousesRowCarriesTheAsk(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.overpaid(t, balSelling1, balWarehouse1, 30_000)
		w.asked(t, balSelling1, balWarehouse1)

		got := rowOf(w.pairs(t, role, &liabilityv1.LiabilityPositionListFilter{UnsettledOnly: true}), balSelling1).
			GetPaymentRequest()
		if got == nil || got.GetCreditorTeamId() != balSelling1 || got.GetDebtorTeamId() != balWarehouse1 ||
			got.GetAmount() != 30_000 {
			t.Errorf("Selling 1's row carries %v, want Selling 1 asking Warehouse 1 for Rp 30.000", got)
		}
	})
}

// 10 — the four managers want to see what is owed (2 teams, one of them Selling 2 · filter search: Selling 2), call
// LiabilityPositionList → only Selling 2 listed.
func TestPositionAcceptance_10_ASearchListsOnlyThatTeam(t *testing.T) {
	balEachRole(t, balFourManagers, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		us := balTeamOf(role)
		w.owe(t, balSelling2, us, 10_000, feeOwed(balSelling2, us))
		w.owe(t, balOtherTeam(role), us, 20_000, feeOwed(balOtherTeam(role), us))

		res := w.pairs(t, role, &liabilityv1.LiabilityPositionListFilter{Q: "Selling 2"})

		if got := counterparties(res); !sameIDs(got, []uint64{balSelling2}) {
			t.Errorf("the search lists %v, want only Selling 2 (%d)", got, balSelling2)
		}
	})
}

// 11 — selling:owner and selling:admin want to see what is owed (Warehouse 1 and Selling 2 · filter team type:
// warehouse), call LiabilityPositionList → only warehouse teams listed.
func TestPositionAcceptance_11_TheTeamTypeListsOnlyWarehouses(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 10_000, liability_v1.SourceTypeOrderFee)
		w.owe(t, balSelling2, balSelling1, 20_000, liability_v1.SourceTypeProductFee)

		res := w.pairs(t, role, &liabilityv1.LiabilityPositionListFilter{
			CounterpartyType: teamv1.TeamType_TEAM_TYPE_WAREHOUSE,
		})

		if got := counterparties(res); !sameIDs(got, []uint64{balWarehouse1}) {
			t.Errorf("team type warehouse lists %v, want only Warehouse 1 (%d)", got, balWarehouse1)
		}
	})
}

// 12 — the four managers want to see what is owed (2 teams, Selling 2 with a payment awaiting · filter awaiting my
// confirmation: on), call LiabilityPositionList → only that team listed.
func TestPositionAcceptance_12_AwaitingOnlyListsThatTeam(t *testing.T) {
	balEachRole(t, balFourManagers, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		us := balTeamOf(role)
		w.owe(t, balSelling2, us, 10_000, feeOwed(balSelling2, us))
		w.recorded(t, balSelling2, us, 10_000)
		w.owe(t, balOtherTeam(role), us, 20_000, feeOwed(balOtherTeam(role), us))

		res := w.pairs(t, role, &liabilityv1.LiabilityPositionListFilter{AwaitingOnly: true})

		if got := counterparties(res); !sameIDs(got, []uint64{balSelling2}) {
			t.Errorf("awaiting my confirmation lists %v, want only Selling 2 (%d)", got, balSelling2)
		}
	})
}

// 13 — the four managers want to see what is owed (Selling 2 square · filter unsettled only: off), call
// LiabilityPositionList → square team listed as square.
func TestPositionAcceptance_13_ASquareTeamIsListedAsSquare(t *testing.T) {
	balEachRole(t, balFourManagers, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		us := balTeamOf(role)
		w.owe(t, balSelling2, us, 24_000, feeOwed(balSelling2, us))
		paid := w.recorded(t, balSelling2, us, 24_000)
		w.confirmed(t, us, paid.GetId())

		row := rowOf(w.pairs(t, role, &liabilityv1.LiabilityPositionListFilter{UnsettledOnly: false}), balSelling2)
		if row == nil {
			t.Fatal("Selling 2 is not listed with unsettled only off")
		}

		if row.GetBalance() != 0 || row.GetOldestUnsettledAtUnix() != 0 {
			t.Errorf("Selling 2 reads balance %v, oldest %d — want square: 0, no age", row.GetBalance(),
				row.GetOldestUnsettledAtUnix())
		}
	})
}

// 15 — warehouse:owner and warehouse:admin want to see what is owed (owes Selling 1 Rp 300.000 after an overpayment),
// call LiabilityPositionList (the pair page: narrowed to Selling 1) → net position Rp 300.000, "you owe them" ·
// payable Rp 300.000.
func TestPositionAcceptance_15_TheWarehousesPairOwesThem(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.overpaid(t, balSelling1, balWarehouse1, 300_000)

		res := w.pairs(t, role, &liabilityv1.LiabilityPositionListFilter{CounterpartyId: balSelling1})

		row := rowOf(res, balSelling1)
		if row.GetBalance() != -300_000 {
			t.Errorf("the net position reads %v, want -300.000 — negative is \"you owe them\"", row.GetBalance())
		}

		if res.GetTotalPayable() != 300_000 || res.GetTotalReceivable() != 0 {
			t.Errorf("payable %v, receivable %v — want Rp 300.000 payable, nothing receivable", res.GetTotalPayable(),
				res.GetTotalReceivable())
		}
	})
}

// 16 — the four managers want to see what is owed (order fee Rp 5.000 · payment Rp 300.000 accepted), call
// LiabilityLogList → each entry with what caused it, who recorded it and its amount · balance after runs row to row.
// The pair is Selling 1 and Warehouse 1, read from the role's own side; the payment is accepted by Warehouse 1's owner.
func TestPositionAcceptance_16_EachEntrySaysWhatWhoAndHowMuch(t *testing.T) {
	balEachRole(t, balFourManagers, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		fee := w.owe(t, balSelling1, balWarehouse1, 5_000, liability_v1.SourceTypeOrderFee)
		paid := w.recorded(t, balSelling1, balWarehouse1, 300_000)
		balMust(t, w, role_basev1.Role_ROLE_WAREHOUSE_OWNER, w.payments.LiabilityPaymentConfirm,
			&liabilityv1.LiabilityPaymentConfirmRequest{
				TeamId:      balWarehouse1,
				PaymentId:   paid.GetId(),
				ToAccountId: balAccount(balWarehouse1, 1),
			})

		// From Selling 1's side the fee is payable and the payment receivable; Warehouse 1 reads both the other way.
		sign := 1.0
		if balTeamOf(role) == balWarehouse1 {
			sign = -1
		}

		_, rows := w.ledger(t, role, &liabilityv1.LiabilityLogListFilter{CounterpartyId: balOtherTeam(role)})
		if len(rows) != 2 {
			t.Fatalf("%d entries, want the fee and the payment", len(rows))
		}

		// Newest first: the payment, then the fee.
		want := []struct {
			source liabilityv1.LiabilitySourceType
			id     uint64
			actor  uint64
			amount float64
			after  float64
		}{
			{liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_PAYMENT, paid.GetId(),
				balPerson(role_basev1.Role_ROLE_WAREHOUSE_OWNER), sign * 300_000, sign * 295_000},
			{liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_ORDER_FEE, fee, 9_196_499, sign * -5_000, sign * -5_000},
		}

		for i, row := range rows {
			if row.GetSourceType() != want[i].source || row.GetSourceId() != want[i].id ||
				row.GetActorId() != want[i].actor || row.GetAmount() != want[i].amount {
				t.Errorf("entry %d: %v #%d by %d, %v — want %v #%d by %d, %v", i, row.GetSourceType(),
					row.GetSourceId(), row.GetActorId(), row.GetAmount(), want[i].source, want[i].id, want[i].actor,
					want[i].amount)
			}

			if row.GetBalanceAfter() != want[i].after {
				t.Errorf("entry %d: balance after %v, want %v — running row to row", i, row.GetBalanceAfter(),
					want[i].after)
			}
		}
	})
}

// 18 — the four managers want to see what is owed (entries both ways · filter tab: receivable), call LiabilityLogList →
// only what they owe us listed.
func TestPositionAcceptance_18_TheReceivableTabListsOnlyWhatTheyOweUs(t *testing.T) {
	balEachRole(t, balFourManagers, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		us, them := balTeamOf(role), balOtherTeam(role)

		owedUs := w.owe(t, them, us, 20_000, feeOwed(them, us))
		w.owe(t, us, them, 5_000, feeOwed(us, them))

		_, rows := w.ledger(t, role, &liabilityv1.LiabilityLogListFilter{
			CounterpartyId: them,
			Direction:      liabilityv1.LiabilityLogDirection_LIABILITY_LOG_DIRECTION_RECEIVABLE,
		})

		if len(rows) != 1 || rows[0].GetSourceId() != owedUs || rows[0].GetAmount() != 20_000 {
			t.Errorf("the receivable tab lists %v, want only the Rp 20.000 they owe us (#%d)", rows, owedUs)
		}
	})
}

// 19 — the four managers want to see what is owed (entries in Oct and Nov · filter date: 1–7 Nov), call
// LiabilityLogList → only that week's entries · net position still the whole pair's.
func TestPositionAcceptance_19_AWeeksEntriesUnderTheWholePairsNet(t *testing.T) {
	balEachRole(t, balFourManagers, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		us, them := balTeamOf(role), balOtherTeam(role)

		dated := func(amount float64, at string) uint64 {
			id := w.owe(t, them, us, amount, feeOwed(them, us))

			err := w.db.Exec(`UPDATE liability_logs SET created_at = ? WHERE source_id = ?`, jakartaAt(t, at), id).Error
			if err != nil {
				t.Fatalf("date entry #%d: %v", id, err)
			}

			return id
		}

		dated(1_000, "2026-10-20 12:00:00")
		inWeek := dated(2_000, "2026-11-03 12:00:00")
		dated(4_000, "2026-11-20 12:00:00")

		res, rows := w.ledger(t, role, &liabilityv1.LiabilityLogListFilter{
			CounterpartyId: them,
			From:           "2026-11-01",
			To:             "2026-11-07",
		})

		if len(rows) != 1 || rows[0].GetSourceId() != inWeek {
			t.Errorf("1–7 Nov lists %v, want only the 3 Nov entry (#%d)", rows, inWeek)
		}

		if res.GetBalance() != 7_000 {
			t.Errorf("the net position reads %v under the filter, want the whole pair's 7.000", res.GetBalance())
		}
	})
}

// 0 (the tester's go_only, draft id 0) — who may read what is owed: the four managers read their own team's pairs,
// another team's pairs answer nothing; `selling:cs` and `warehouse:staff` are refused (the refusal half of 9).
func TestPositionAcceptance_0_WhoMayReadWhatIsOwed(t *testing.T) {
	cases := []balPolicyCase{
		{role_basev1.Role_ROLE_SELLING_OWNER, true},
		{role_basev1.Role_ROLE_SELLING_ADMIN, true},
		{role_basev1.Role_ROLE_WAREHOUSE_OWNER, true},
		{role_basev1.Role_ROLE_WAREHOUSE_ADMIN, true},
		{role_basev1.Role_ROLE_SELLING_CS, false},
		{role_basev1.Role_ROLE_WAREHOUSE_STAFF, false},
	}

	balAdmits(t, "LiabilityPositionList", cases,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityPositionListRequest]) (*connect.Response[liabilityv1.LiabilityPositionListResponse], error) {
			return w.reads.LiabilityPositionList
		},
		func(team uint64) *liabilityv1.LiabilityPositionListRequest {
			return &liabilityv1.LiabilityPositionListRequest{TeamId: team, Page: balPage()}
		})

	balAdmits(t, "LiabilityLogList", cases,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityLogListRequest]) (*connect.Response[liabilityv1.LiabilityLogListResponse], error) {
			return w.reads.LiabilityLogList
		},
		func(team uint64) *liabilityv1.LiabilityLogListRequest {
			return &liabilityv1.LiabilityLogListRequest{TeamId: team,
				Filter: &liabilityv1.LiabilityLogListFilter{CounterpartyId: balSelling2}, Page: balPage()}
		})

	balAdmits(t, "LiabilityPaymentList", cases,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityPaymentListRequest]) (*connect.Response[liabilityv1.LiabilityPaymentListResponse], error) {
			return w.payments.LiabilityPaymentList
		},
		func(team uint64) *liabilityv1.LiabilityPaymentListRequest {
			return &liabilityv1.LiabilityPaymentListRequest{TeamId: team, Page: balPage()}
		})

	balAdmits(t, "LiabilityTermsList", cases,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityTermsListRequest]) (*connect.Response[liabilityv1.LiabilityTermsListResponse], error) {
			return w.terms.LiabilityTermsList
		},
		func(team uint64) *liabilityv1.LiabilityTermsListRequest {
			return &liabilityv1.LiabilityTermsListRequest{TeamId: team, Page: balPage()}
		})
}
