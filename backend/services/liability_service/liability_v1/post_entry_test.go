package liability_v1_test

import (
	"context"
	"errors"
	"math"
	"testing"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// The two teams in every test below: a selling team that owes, and a warehouse that is owed.
const (
	selling   uint64 = 2
	warehouse uint64 = 900
)

func post(
	t *testing.T,
	svc *liability_v1.Service,
	db *gorm.DB,
	p liability_v1.Posting,
) (uint64, error) {
	t.Helper()

	return svc.PostEntry(context.Background(), db, p)
}

func codFee(amount float64, sourceID uint64) liability_v1.Posting {
	return liability_v1.Posting{
		DebtorTeamID:   selling,
		CreditorTeamID: warehouse,
		Amount:         amount,
		SourceType:     liability_v1.SourceTypeIncidentalFee,
		SourceID:       sourceID,
	}
}

func balanceOf(t *testing.T, db *gorm.DB, teamID, counterpartyID uint64) float64 {
	t.Helper()

	var row liability_service_models.LiabilityBalance

	err := db.
		Where("team_id = ? AND counterparty_id = ?", teamID, counterpartyID).
		Take(&row).
		Error
	if err != nil {
		t.Fatalf("read balance (%d -> %d): %v", teamID, counterpartyID, err)
	}

	return row.Balance
}

// BOTH LEGS, ONE TRANSACTION, EXACT NEGATIVES. If posting could write one side, the books would be
// silently wrong the first time anybody forgot the other.
func TestPostEntry_WritesBothLegs(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	groupID, err := post(t, svc, db, codFee(15000, 77))
	if err != nil {
		t.Fatalf("PostEntry: %v", err)
	}

	var entries []liability_service_models.LiabilityLog

	err = db.Where("group_id = ?", groupID).Order("id").Find(&entries).Error
	if err != nil {
		t.Fatalf("read entries: %v", err)
	}

	if len(entries) != 2 {
		t.Fatalf("%d entries in group %d, want 2 — a movement has two sides", len(entries), groupID)
	}

	if entries[0].Amount+entries[1].Amount != 0 {
		t.Fatalf("legs sum to %v, want 0 — they must be exact negatives",
			entries[0].Amount+entries[1].Amount)
	}

	// The CREDITOR is owed: positive. The debtor's side is the mirror.
	if balanceOf(t, db, warehouse, selling) != 15000 {
		t.Fatalf("warehouse balance = %v, want +15000 (a receivable is positive)",
			balanceOf(t, db, warehouse, selling))
	}

	if balanceOf(t, db, selling, warehouse) != -15000 {
		t.Fatalf("selling balance = %v, want -15000 (a payable is negative)",
			balanceOf(t, db, selling, warehouse))
	}
}

// IDEMPOTENCY, and the reason it is load-bearing: order fees arrive on Pub/Sub, which delivers at
// least once. A redelivered movement must be a normal answer the consumer can ACK.
func TestPostEntry_RefusesTheSameMovementTwice(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	_, err := post(t, svc, db, codFee(15000, 77))
	if err != nil {
		t.Fatalf("first posting: %v", err)
	}

	_, err = post(t, svc, db, codFee(15000, 77))
	if !errors.Is(err, liability_v1.ErrAlreadyPosted) {
		t.Fatalf("second posting returned %v, want ErrAlreadyPosted", err)
	}
}

// A REVERSAL IS NOT A DUPLICATE. It shares source type, source id and counterparty with the entry it
// undoes — so `reversal` has to be in the idempotency key, or the compensating entry is silently
// swallowed and the fee is never returned.
func TestPostEntry_AReversalIsNotADuplicate(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	_, err := post(t, svc, db, codFee(15000, 77))
	if err != nil {
		t.Fatalf("fee: %v", err)
	}

	reversal := codFee(15000, 77)
	reversal.Reversal = true

	_, err = post(t, svc, db, reversal)
	if err != nil {
		t.Fatalf("reversal: %v", err)
	}

	// The balance nets to zero…
	if got := balanceOf(t, db, warehouse, selling); got != 0 {
		t.Fatalf("balance after reversal = %v, want 0", got)
	}

	// …and the history still shows both. "The fee briefly existed" is what an audit needs to see.
	var entries int64

	err = db.
		Model(&liability_service_models.LiabilityLog{}).
		Where("team_id = ? AND counterparty_id = ?", warehouse, selling).
		Count(&entries).
		Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	if entries != 2 {
		t.Fatalf("%d entries, want 2 — a reversal must not delete what it reverses", entries)
	}

	// And a DOUBLE cancel does not reverse twice.
	_, err = post(t, svc, db, reversal)
	if !errors.Is(err, liability_v1.ErrAlreadyPosted) {
		t.Fatalf("second reversal returned %v, want ErrAlreadyPosted", err)
	}
}

// ONE ORDER POSTS SEVERAL ENTRIES — a handling fee to the warehouse plus a product fee per owning
// team — so the key includes the counterparty. Keyed on source_id alone, the second would vanish.
func TestPostEntry_OneSourceCanOweSeveralCounterparties(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	const owner uint64 = 5

	_, err := post(t, svc, db, liability_v1.Posting{
		DebtorTeamID: selling, CreditorTeamID: warehouse, Amount: 12000,
		SourceType: liability_v1.SourceTypeOrderFee, SourceID: 412,
	})
	if err != nil {
		t.Fatalf("handling fee: %v", err)
	}

	_, err = post(t, svc, db, liability_v1.Posting{
		DebtorTeamID: selling, CreditorTeamID: owner, Amount: 72000,
		SourceType: liability_v1.SourceTypeProductFee, SourceID: 412,
	})
	if err != nil {
		t.Fatalf("product fee on the same order: %v", err)
	}

	if got := balanceOf(t, db, selling, warehouse); got != -12000 {
		t.Fatalf("owed to the warehouse = %v, want -12000", got)
	}

	if got := balanceOf(t, db, selling, owner); got != -72000 {
		t.Fatalf("owed to the product owner = %v, want -72000", got)
	}
}

// THE BALANCE IS A PROJECTION (§4.8). If it cannot be recomputed from the entries alone, the ledger
// cannot be audited — so this recomputes it the way an auditor would.
func TestPostEntry_TheBalanceIsRecomputableFromTheEntries(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	for i, amount := range []float64{15000, 4000, 9000} {
		_, err := post(t, svc, db, codFee(amount, uint64(100+i)))
		if err != nil {
			t.Fatalf("posting %d: %v", i, err)
		}
	}

	var summed float64

	err := db.
		Model(&liability_service_models.LiabilityLog{}).
		Where("team_id = ? AND counterparty_id = ?", warehouse, selling).
		Select("COALESCE(SUM(amount), 0)").
		Scan(&summed).
		Error
	if err != nil {
		t.Fatalf("sum entries: %v", err)
	}

	if stored := balanceOf(t, db, warehouse, selling); stored != summed {
		t.Fatalf("stored balance %v != sum of entries %v — the projection has drifted",
			stored, summed)
	}
}

// EACH LEG CARRIES ITS OWN SIDE'S BALANCE, whichever row the posting locked first. PostEntry moves the pair's two
// rows smaller team id first (#511) and writes the entries after, so each entry must be handed the balance of ITS
// side — both ways round: the selling team (2) owing the warehouse (900) takes the debtor's row first, the warehouse
// owing the selling team takes the creditor's.
func TestPostEntry_EachLegCarriesItsOwnSidesBalance(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	for i, p := range []liability_v1.Posting{
		codFee(15000, 300),
		{DebtorTeamID: warehouse, CreditorTeamID: selling, Amount: 4000, SourceType: liability_v1.SourceTypeBrokenGood, SourceID: 301},
	} {
		groupID, err := post(t, svc, db, p)
		if err != nil {
			t.Fatalf("posting %d: %v", i, err)
		}

		var legs []liability_service_models.LiabilityLog

		err = db.Where("group_id = ?", groupID).Order("id").Find(&legs).Error
		if err != nil {
			t.Fatalf("read legs: %v", err)
		}

		if len(legs) != 2 || legs[0].TeamID != p.CreditorTeamID {
			t.Fatalf("posting %d: legs %+v — want two, the creditor's first", i, legs)
		}

		for _, leg := range legs {
			if side := balanceOf(t, db, leg.TeamID, leg.CounterpartyID); leg.BalanceAfter != side {
				t.Fatalf("posting %d: the leg of %d → %d says balance_after %v, its side holds %v",
					i, leg.TeamID, leg.CounterpartyID, leg.BalanceAfter, side)
			}
		}
	}
}

// AGEING. The clock starts as the balance leaves zero, survives further debt, and is cleared only
// when the pair is square — which is what makes "oldest unsettled 47 days" mean anything.
func TestPostEntry_TheAgeingClockStartsAndStops(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	_, err := post(t, svc, db, codFee(15000, 77))
	if err != nil {
		t.Fatalf("first fee: %v", err)
	}

	first := readBalance(t, db, warehouse, selling)
	if first.OldestUnsettledAt == nil {
		t.Fatal("no ageing clock after the first debt — the position screen has nothing to show")
	}

	// More debt must NOT restart the clock: the oldest unsettled is still the oldest.
	_, err = post(t, svc, db, codFee(4000, 78))
	if err != nil {
		t.Fatalf("second fee: %v", err)
	}

	second := readBalance(t, db, warehouse, selling)
	if second.OldestUnsettledAt == nil || !second.OldestUnsettledAt.Equal(*first.OldestUnsettledAt) {
		t.Fatalf("the clock moved on a second debt (%v -> %v)",
			first.OldestUnsettledAt, second.OldestUnsettledAt)
	}

	// Settling in full stops it.
	_, err = post(t, svc, db, liability_v1.Posting{
		DebtorTeamID: warehouse, CreditorTeamID: selling, Amount: 19000,
		SourceType: liability_v1.SourceTypePayment, SourceID: 1,
	})
	if err != nil {
		t.Fatalf("payment: %v", err)
	}

	settled := readBalance(t, db, warehouse, selling)
	if settled.Balance != 0 {
		t.Fatalf("balance = %v after settling in full, want 0", settled.Balance)
	}

	if settled.OldestUnsettledAt != nil {
		t.Fatalf("the ageing clock survived a full liability (%v)", settled.OldestUnsettledAt)
	}
}

// readBalance returns a FRESH struct every time, and that is not fussiness.
//
// GORM scans into whatever it is given, and a NULL column leaves the destination field UNTOUCHED —
// so reusing one struct across reads makes a cleared `oldest_unsettled_at` look like one that was
// never cleared. The first version of this test did exactly that and reported a bug in the SQL that
// was not there.
func readBalance(
	t *testing.T,
	db *gorm.DB,
	teamID, counterpartyID uint64,
) liability_service_models.LiabilityBalance {
	t.Helper()

	var row liability_service_models.LiabilityBalance

	err := db.
		Where("team_id = ? AND counterparty_id = ?", teamID, counterpartyID).
		Take(&row).
		Error
	if err != nil {
		t.Fatalf("read balance (%d -> %d): %v", teamID, counterpartyID, err)
	}

	return row
}

// PostEntry is POLICY-FREE but not credulous. Each of these would corrupt the ledger quietly rather
// than loudly, which is why they are refused at the door.
func TestPostEntry_RefusesPostingsThatCannotMeanAnything(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	cases := []struct {
		name string
		p    liability_v1.Posting
	}{
		{"a team owing itself", liability_v1.Posting{
			DebtorTeamID: selling, CreditorTeamID: selling, Amount: 100,
			SourceType: liability_v1.SourceTypeIncidentalFee, SourceID: 1,
		}},
		// A zero would change nothing while consuming the pair's idempotency key for that source, so
		// the real fee would later be swallowed as a duplicate.
		{"a zero amount", liability_v1.Posting{
			DebtorTeamID: selling, CreditorTeamID: warehouse, Amount: 0,
			SourceType: liability_v1.SourceTypeIncidentalFee, SourceID: 1,
		}},
		{"a negative amount", liability_v1.Posting{
			DebtorTeamID: selling, CreditorTeamID: warehouse, Amount: -100,
			SourceType: liability_v1.SourceTypeIncidentalFee, SourceID: 1,
		}},
		{"no stated cause", liability_v1.Posting{
			DebtorTeamID: selling, CreditorTeamID: warehouse, Amount: 100, SourceID: 1,
		}},
		{"only one side", liability_v1.Posting{
			DebtorTeamID: selling, Amount: 100,
			SourceType: liability_v1.SourceTypeIncidentalFee, SourceID: 1,
		}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := post(t, svc, db, tc.p)
			if err == nil {
				t.Fatalf("accepted %s", tc.name)
			}
		})
	}
}

// A POSTING JOINS THE CALLER'S TRANSACTION — the whole reason PostEntry takes a `tx`. The COD
// obligation is written in the same transaction as the restock acceptance (#184), so a rollback must
// take the ledger entry with it. If it did not, a failed acceptance would leave a debt nobody owes.
func TestPostEntry_RollsBackWithItsCallersTransaction(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	sentinel := errors.New("the caller's work failed")

	err := db.Transaction(func(tx *gorm.DB) error {
		_, postErr := svc.PostEntry(context.Background(), tx, codFee(15000, 77))
		if postErr != nil {
			return postErr
		}

		return sentinel
	})
	if !errors.Is(err, sentinel) {
		t.Fatalf("transaction returned %v, want the sentinel", err)
	}

	var entries int64

	err = db.Model(&liability_service_models.LiabilityLog{}).Count(&entries).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	if entries != 0 {
		t.Fatalf("%d entries survived a rolled-back transaction", entries)
	}
}

// logSum is Σ amount over one side's legs — what the balance must always equal.
func logSum(t *testing.T, db *gorm.DB, teamID, counterpartyID uint64) float64 {
	t.Helper()

	var sum float64

	err := db.
		Raw(`SELECT COALESCE(SUM(amount), 0) FROM liability_logs WHERE team_id = ? AND counterparty_id = ?`,
			teamID, counterpartyID).
		Scan(&sum).
		Error
	if err != nil {
		t.Fatalf("sum logs: %v", err)
	}

	return sum
}

// THE FREEZE POINT, EXACT (the-backend-never-rounds-money): a fraction — an order's percentage fee, a loss at a FIFO unit
// cost — is stored as it is, never rounded. Both legs carry the same exact figure (316,675 posts 316,675), and the
// balance equals the sum of its logs within the tolerance.
func TestPostEntry_StoresAFractionExact(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	for i, amount := range []float64{1234.5, 0.6, 2_499.4999, 316.675} {
		_, err := post(t, svc, db, codFee(amount, uint64(500+i)))
		if err != nil {
			t.Fatalf("PostEntry %v: %v", amount, err)
		}
	}

	var legs []liability_service_models.LiabilityLog

	err := db.Where("source_id BETWEEN 500 AND 503").Order("id").Find(&legs).Error
	if err != nil {
		t.Fatalf("read legs: %v", err)
	}

	want := map[uint64]float64{500: 1234.5, 501: 0.6, 502: 2_499.4999, 503: 316.675}

	for _, leg := range legs {
		abs := leg.Amount
		if abs < 0 {
			abs = -abs
		}

		if abs != want[leg.SourceID] {
			t.Fatalf("leg of source %d = %v, want exactly %v", leg.SourceID, leg.Amount, want[leg.SourceID])
		}
	}

	if got := balanceOf(t, db, warehouse, selling); !san_money.Equal(got, 4_051.2749) {
		t.Fatalf("warehouse balance = %v, want 4.051,2749 (1.234,5 + 0,6 + 2.499,4999 + 316,675)", got)
	}

	for _, side := range [][2]uint64{{warehouse, selling}, {selling, warehouse}} {
		if got, sum := balanceOf(t, db, side[0], side[1]), logSum(t, db, side[0], side[1]); !san_money.Equal(got, sum) {
			t.Fatalf("balance %v != Σ logs %v for %d → %d", got, sum, side[0], side[1])
		}
	}
}

// Float dust below 4 places is no movement, and NaN or an infinity is not money: all three are refused BEFORE anything is
// written, so no idempotency key is spent on them. (Rp 0,4 is a real movement now — nothing rounds it away.)
func TestPostEntry_RefusesDustOrAnAmountThatIsNotFinite(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	for i, amount := range []float64{0.00001, math.NaN(), math.Inf(1)} {
		_, err := post(t, svc, db, codFee(amount, uint64(600+i)))
		if err == nil {
			t.Fatalf("PostEntry %v: want a refusal", amount)
		}
	}

	var n int64

	err := db.Model(&liability_service_models.LiabilityLog{}).Where("source_id BETWEEN 600 AND 602").Count(&n).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	if n != 0 {
		t.Fatalf("%d legs written for refused postings, want 0", n)
	}
}
