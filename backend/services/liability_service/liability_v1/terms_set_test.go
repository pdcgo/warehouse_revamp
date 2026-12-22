package liability_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// setTerms is the call under test, wrapped so each case reads as the thing it is asserting rather
// than as request plumbing. `limit` is a POINTER on purpose — nil is the "unlimited" case, and a
// helper taking a plain number could not express it.
func putTerms(
	t *testing.T,
	svc *liability_v1.Service,
	teamID, counterpartyID uint64,
	limit *float64,
) *liabilityv1.LiabilityTerms {
	t.Helper()

	res, err := svc.LiabilityTermsSet(context.Background(),
		connect.NewRequest(&liabilityv1.LiabilityTermsSetRequest{
			TeamId:         teamID,
			CounterpartyId: counterpartyID,
			CreditLimit:    limit,
		}))
	if err != nil {
		t.Fatalf("LiabilityTermsSet(%d -> %d): %v", teamID, counterpartyID, err)
	}

	return res.Msg.GetTerms()
}

func rupiah(v float64) *float64 { return &v }

// THE LIMIT EXISTS ONLY IF SOMEBODY CAN WRITE IT — the test that the write path is real.
func TestTermsSet_WritesTheLimit(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	got := putTerms(t, svc, warehouse, selling, rupiah(50_000_000))

	if got.GetCreditLimit() != 50_000_000 {
		t.Fatalf("credit_limit = %v, want 50000000", got.GetCreditLimit())
	}
}

// ⚠ THE TRAP THIS WHOLE FIELD EXISTS TO AVOID. An ABSENT limit is UNLIMITED credit; a limit of 0 is
// NO credit at all. They are opposites, so the handler must not read the value through
// `GetCreditLimit()`, which flattens both to 0 — doing that would grant infinite credit to the team
// somebody just froze.
func TestTermsSet_AbsentLimitIsUnlimitedAndZeroIsNoCredit(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	unlimited := putTerms(t, svc, warehouse, selling, nil)
	if unlimited.CreditLimit != nil {
		t.Fatalf("an omitted limit stored %v, want ABSENT (unlimited)", unlimited.GetCreditLimit())
	}

	frozen := putTerms(t, svc, warehouse, selling, rupiah(0))
	if frozen.CreditLimit == nil {
		t.Fatal("a limit of 0 stored as ABSENT — that grants unlimited credit to a frozen team")
	}

	if frozen.GetCreditLimit() != 0 {
		t.Fatalf("credit_limit = %v, want 0 (no credit at all)", frozen.GetCreditLimit())
	}
}

// SETTING TWICE EDITS, IT DOES NOT FAIL. "Set the rate" is one act whether or not a row exists — a
// create that failed on the second edit would make the screen's Save button work only once.
func TestTermsSet_IsAnUpsert(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	putTerms(t, svc, warehouse, selling, rupiah(50_000_000))
	got := putTerms(t, svc, warehouse, selling, rupiah(80_000_000))

	if got.GetCreditLimit() != 80_000_000 {
		t.Fatalf("after re-set: limit = %v — want 80000000", got.GetCreditLimit())
	}

	var rows int64

	err := db.Table("liability_terms").
		Where("team_id = ? AND counterparty_id = ?", warehouse, selling).
		Count(&rows).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	if rows != 1 {
		t.Fatalf("%d rows for one pair, want 1 — the upsert inserted instead of updating", rows)
	}
}

// LIFTING A LIMIT MUST BE POSSIBLE WITHOUT DELETING THE ROW. Re-setting with the limit omitted
// clears it back to unlimited; COALESCE-ing to the stored value would make a limit permanent once set.
func TestTermsSet_OmittingTheLimitClearsIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	putTerms(t, svc, warehouse, selling, rupiah(50_000_000))
	got := putTerms(t, svc, warehouse, selling, nil)

	if got.CreditLimit != nil {
		t.Fatalf("limit = %v after omitting it, want ABSENT — a limit cannot be lifted",
			got.GetCreditLimit())
	}
}

// COUNTERPARTY 0 IS THE DEFAULT ROW, not a missing value — the rate applying to every team without
// one of their own. It is the entire override mechanism, so it must be writable.
func TestTermsSet_CounterpartyZeroWritesTheDefaultRow(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	got := putTerms(t, svc, warehouse, 0, rupiah(10_000_000))

	if got.GetCounterpartyId() != 0 {
		t.Fatalf("counterparty_id = %d, want 0 (the default row)", got.GetCounterpartyId())
	}

	if got.GetCreditLimit() != 10_000_000 {
		t.Fatalf("default credit_limit = %v, want 10000000", got.GetCreditLimit())
	}
}

// A TEAM CANNOT SET TERMS AGAINST ITSELF. The DB has the same CHECK, but a constraint violation
// reaches the caller as an internal error — a mistake worth naming is named.
func TestTermsSet_RefusesTermsAgainstYourself(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	_, err := svc.LiabilityTermsSet(context.Background(),
		connect.NewRequest(&liabilityv1.LiabilityTermsSetRequest{
			TeamId:         warehouse,
			CounterpartyId: warehouse,
		}))
	if err == nil {
		t.Fatal("setting terms against yourself succeeded, want InvalidArgument")
	}

	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("code = %v, want InvalidArgument", connect.CodeOf(err))
	}

	wantRefusal(t, err, "same_team")
}

// TERMS ARE PER CREDITOR. The warehouse's rate toward the selling team is not the selling team's rate
// toward the warehouse — reading the pair backwards must find nothing, or a debtor would be able to
// discover (and a bug could apply) somebody else's configuration.
func TestTermsSet_IsDirectional(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	putTerms(t, svc, warehouse, selling, nil)

	var reverse int64

	err := db.Table("liability_terms").
		Where("team_id = ? AND counterparty_id = ?", selling, warehouse).
		Count(&reverse).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	if reverse != 0 {
		t.Fatalf("%d rows on the reverse pair, want 0 — terms are the creditor's own", reverse)
	}
}
