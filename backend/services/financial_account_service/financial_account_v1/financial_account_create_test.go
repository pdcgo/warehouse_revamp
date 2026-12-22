package financial_account_v1_test

import (
	"strings"
	"testing"

	"connectrpc.com/connect"

	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
)

// an-account-opens-with-a-log-row: the opening balance is the first row, posted with the account.
func TestFinancialAccountCreate_OpensWithItsBalanceAsARow(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	a := mustCreate(t, svc, bca(teamA, "BCA Operasional", "1111000001", 2_500_000))

	if a.GetStatus() != financial_accountv1.FinancialAccountStatus_FINANCIAL_ACCOUNT_STATUS_ACTIVE || a.GetName() != "BCA Operasional" {
		t.Fatalf("created = %+v", a)
	}

	if got := balance(t, db, a.GetId()); got != 2_500_000 {
		t.Fatalf("balance = %v, want 2.500.000", got)
	}

	rows := logs(t, db, a.GetId())
	if len(rows) != 1 || rows[0].ChangeType != m.ChangeOpeningBalance || rows[0].BalanceAfter != 2_500_000 || rows[0].ActorID != ani {
		t.Fatalf("logs = %+v", rows)
	}

	// the-daily-row-is-written-with-the-log-row — on the picked day, in Jakarta.
	reports := daily(t, db, a.GetId())
	if len(reports) != 1 || reports[0].Day.Format("2006-01-02") != day(10) || reports[0].CloseBalance != 2_500_000 || reports[0].OpeningBalance != 2_500_000 {
		t.Fatalf("daily = %+v", reports)
	}
}

// Even at 0 — every statement starts with a row (my spec, accepted).
func TestFinancialAccountCreate_AZeroOpeningIsStillARow(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	a := mustCreate(t, svc, cash(teamA, "Kas Toko", 0))

	if rows := logs(t, db, a.GetId()); len(rows) != 1 || rows[0].Change != 0 {
		t.Fatalf("logs = %+v", rows)
	}

	// A cash box has no number.
	if a.GetAccountNumber() != "" {
		t.Fatalf("number = %q", a.GetAccountNumber())
	}
}

// a-real-account-is-recorded-once — across ALL teams.
func TestFinancialAccountCreate_RefusesANumberRecordedInAnotherTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mustCreate(t, svc, bca(teamB, "BCA B", "2222000002", 0))

	_, err := create(svc, bca(teamA, "BCA A", "2222000002", 0))
	if code := connectCode(t, err); code != connect.CodeAlreadyExists {
		t.Fatalf("code = %v, want AlreadyExists", code)
	}

	wantRefusal(t, err, "account_number_recorded")

	if !strings.Contains(err.Error(), "already recorded") {
		t.Fatalf("message = %q", err.Error())
	}
}

// Another provider with the same digits is another account.
func TestFinancialAccountCreate_TheSameDigitsAtAnotherProviderAreAnotherAccount(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mustCreate(t, svc, bca(teamA, "BCA", "3333000003", 0))

	bni := bca(teamA, "BNI", "3333000003", 0)
	bni.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BNI
	mustCreate(t, svc, bni)
}

func TestFinancialAccountCreate_ANameIsUniqueInTheTeamOnly(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mustCreate(t, svc, cash(teamA, "Kas", 0))

	_, err := create(svc, cash(teamA, "  kas ", 0))
	if code := connectCode(t, err); code != connect.CodeAlreadyExists {
		t.Fatalf("code = %v, want AlreadyExists", code)
	}

	wantRefusal(t, err, "account_name_taken")

	if got := refusal(t, err).GetAccountNameTaken().GetName(); got != "kas" {
		t.Fatalf("name taken = %q, want kas", got)
	}

	mustCreate(t, svc, cash(teamB, "Kas", 0))
}

// the-type-decides-the-provider: type Lainnya SETS provider Lainnya, so half the pair is refused — a bank at
// provider Lainnya was another-bank-is-provider-lainnya, which the later decision replaced.
func TestFinancialAccountCreate_RefusesHalfALainnyaPairOrTomorrow(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	lainnyaAtBCA := other(teamA, "Lainnya at BCA", "", 0)
	lainnyaAtBCA.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA

	bankAtLainnya := bca(teamA, "Mandiri", "1370000001", 0)
	bankAtLainnya.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_UNKNOWN

	cases := map[string]accountSpec{
		"type Lainnya at a bank provider": lainnyaAtBCA,
		"a bank at provider Lainnya":      bankAtLainnya,
		"a bank with no number":           bca(teamA, "No number", "", 0),
		"a day after today":               func() accountSpec { s := cash(teamA, "Tomorrow", 0); s.on = day(-1); return s }(),
		"below zero":                      cash(teamA, "Negative", -1),
		"no type and no provider":         accountSpec{team: teamA, name: "No type", on: day(0)},
		"a blank name":                    cash(teamA, "   ", 0),
	}

	wantCase := map[string]string{
		"type Lainnya at a bank provider": "other_type_provider_pair",
		"a bank at provider Lainnya":      "other_type_provider_pair",
		"a bank with no number":           "account_number_missing",
		"a day after today":               "future_day",
		"below zero":                      "opening_below_zero",
		"no type and no provider":         "type_and_provider_missing",
		"a blank name":                    "account_name_missing",
	}

	for name, spec := range cases {
		_, err := create(svc, spec)
		if code := connectCode(t, err); code != connect.CodeInvalidArgument {
			t.Errorf("%s: code = %v, want InvalidArgument", name, code)
		}

		wantRefusal(t, err, wantCase[name])
	}
}

// type-and-provider-are-picked-apart — a mismatched pair saves.
func TestFinancialAccountCreate_TypeAndProviderArePickedApart(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	odd := bca(teamA, "ShopeePay as a bank", "081200000001", 0)
	odd.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY

	a := mustCreate(t, svc, odd)
	if a.GetType() != financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT {
		t.Fatalf("type = %v", a.GetType())
	}
}

// the-type-decides-the-provider: a person opens a Lainnya account — type and provider unknown, no number asked —
// and it opens with its row like any other (an-account-opens-with-a-log-row).
func TestFinancialAccountCreate_TypeLainnyaOpensWithoutANumber(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	a := mustCreate(t, svc, other(teamA, "Mandiri Usaha", "", 250_000))

	if a.GetType() != financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_UNKNOWN ||
		a.GetProvider() != financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_UNKNOWN ||
		a.GetAccountNumber() != "" {
		t.Fatalf("account = %+v", a)
	}

	rows := logs(t, db, a.GetId())
	if len(rows) != 1 || rows[0].ChangeType != "opening_balance" || rows[0].Change != 250_000 {
		t.Fatalf("rows = %+v", rows)
	}

	// A number, when given, is still one real account, once — every Lainnya number shares provider Lainnya.
	mustCreate(t, svc, other(teamA, "BRI Gudang", "1370000002", 0))

	_, err := create(svc, other(teamB, "BRI elsewhere", "1370000002", 0))
	if code := connectCode(t, err); code != connect.CodeAlreadyExists {
		t.Fatalf("code = %v, want AlreadyExists", code)
	}

	wantRefusal(t, err, "account_number_recorded")
}

// A Lainnya account is allowed what any unknown one is (the-type-decides-the-provider): money does not go INTO it
// and it is not reconciled — Tentukan Rekening makes it a real one first.
func TestFinancialAccountCreate_ALainnyaIsAllowedWhatAnUnknownIs(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	lainnya := mustCreate(t, svc, other(teamA, "Mandiri Usaha", "", 100_000))
	kas := mustCreate(t, svc, cash(teamA, "Kas", 100_000))

	if err := transfer(svc, teamA, kas.GetId(), lainnya.GetId(), 1_000, day(0)); connectCode(t, err) != connect.CodeInvalidArgument {
		t.Fatalf("a transfer INTO a Lainnya account: %v", err)
	}

	wantRefusal(t, transfer(svc, teamA, kas.GetId(), lainnya.GetId(), 1_000, day(0)), "transfer_into_unknown_account")

	if _, err := reconcile(svc, teamA, lainnya.GetId(), 90_000, "bank app"); err == nil {
		t.Fatal("a Lainnya account was reconciled")
	}

	// Out of it is how the money leaves it — as from the listener's.
	mustTransfer(t, svc, teamA, lainnya.GetId(), kas.GetId(), 100_000, day(0))
}

// otherBank is a bank outside the list — a bank account at provider *Bank lain*, its name saying which bank
// (bank-and-wallet-offer-other).
func otherBank(team uint64, name, number string, opening float64) accountSpec {
	s := bca(team, name, number, opening)
	s.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_OTHER_BANK

	return s
}

// otherWallet is a wallet outside the list — a digital wallet at provider *Dompet lain* (bank-and-wallet-offer-other).
func otherWallet(team uint64, name, number string, opening float64) accountSpec {
	return accountSpec{
		team:     team,
		name:     name,
		typ:      financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_WALLET,
		provider: financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_OTHER_WALLET,
		number:   number,
		opening:  opening,
	}
}

// bank-and-wallet-offer-other: a Mandiri account is a BANK ACCOUNT at *Bank lain*, a GoPay one a DIGITAL WALLET at
// *Dompet lain* — stored as `other_bank` / `other_wallet`, never `unknown`, each opening with its row.
func TestFinancialAccountCreate_AnOtherBankAndAnOtherWalletOpen(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mandiri := mustCreate(t, svc, otherBank(teamA, "Mandiri Operasional", "1370000002", 500_000))
	gopay := mustCreate(t, svc, otherWallet(teamA, "GoPay Operasional", "081300000002", 0))

	if mandiri.GetType() != financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT ||
		mandiri.GetProvider() != financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_OTHER_BANK ||
		mandiri.GetAccountNumber() != "1370000002" {
		t.Fatalf("mandiri = %+v", mandiri)
	}

	if gopay.GetType() != financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_WALLET ||
		gopay.GetProvider() != financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_OTHER_WALLET {
		t.Fatalf("gopay = %+v", gopay)
	}

	stored := map[uint64]string{}
	for _, id := range []uint64{mandiri.GetId(), gopay.GetId()} {
		var a m.FinancialAccount

		err := db.Where("id = ?", id).Take(&a).Error
		if err != nil {
			t.Fatalf("load %d: %v", id, err)
		}

		stored[id] = a.Type + "/" + a.Provider
	}

	if stored[mandiri.GetId()] != "bank_account/other_bank" || stored[gopay.GetId()] != "wallet/other_wallet" {
		t.Fatalf("stored = %v", stored)
	}

	if rows := logs(t, db, mandiri.GetId()); len(rows) != 1 || rows[0].ChangeType != m.ChangeOpeningBalance || rows[0].Change != 500_000 {
		t.Fatalf("mandiri's rows = %+v", rows)
	}
}

// bank-and-wallet-offer-other: the number is still asked and still unique per provider — every bank outside the list
// shares *Bank lain*, so a BRI account with a Mandiri account's digits collides (the spec's ⚠), while the same digits
// at BCA are another account.
func TestFinancialAccountCreate_AnOtherBankStillNeedsAUniqueNumber(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	_, err := create(svc, otherBank(teamA, "Mandiri", "", 0))
	if code := connectCode(t, err); code != connect.CodeInvalidArgument {
		t.Fatalf("no number: code = %v, want InvalidArgument", code)
	}

	wantRefusal(t, err, "account_number_missing")

	_, err = create(svc, otherWallet(teamA, "GoPay", "", 0))
	if code := connectCode(t, err); code != connect.CodeInvalidArgument {
		t.Fatalf("a wallet with no number: code = %v, want InvalidArgument", code)
	}

	wantRefusal(t, err, "account_number_missing")

	mustCreate(t, svc, otherBank(teamA, "Mandiri", "1370000004", 0))

	_, err = create(svc, otherBank(teamB, "BRI Usaha", "1370000004", 0))
	if code := connectCode(t, err); code != connect.CodeAlreadyExists {
		t.Fatalf("the same digits at Bank lain: code = %v, want AlreadyExists", code)
	}

	wantRefusal(t, err, "account_number_recorded")

	mustCreate(t, svc, bca(teamB, "BCA Usaha", "1370000004", 0))
}

// bank-and-wallet-offer-other (my spec): *Bank lain* goes only with a bank account and *Dompet lain* only with a
// digital wallet — every other pair is refused, and nothing is written.
func TestFinancialAccountCreate_AnOtherProviderGoesWithItsOwnTypeOnly(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	bankOnAWallet := otherWallet(teamA, "Bank lain on a wallet", "081300000005", 0)
	bankOnAWallet.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_OTHER_BANK

	walletOnABank := otherBank(teamA, "Dompet lain on a bank", "1370000005", 0)
	walletOnABank.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_OTHER_WALLET

	bankOnCash := cash(teamA, "Bank lain on a cash box", 0)
	bankOnCash.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_OTHER_BANK

	walletOnCash := cash(teamA, "Dompet lain on a cash box", 0)
	walletOnCash.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_OTHER_WALLET

	cases := map[string]accountSpec{
		"Bank lain on a wallet":         bankOnAWallet,
		"Dompet lain on a bank account": walletOnABank,
		"Bank lain on a cash box":       bankOnCash,
		"Dompet lain on a cash box":     walletOnCash,
	}

	for name, spec := range cases {
		_, err := create(svc, spec)
		if code := connectCode(t, err); code != connect.CodeInvalidArgument {
			t.Errorf("%s: code = %v, want InvalidArgument", name, code)

			continue
		}

		wantRefusal(t, err, "other_provider_type")

		if !strings.Contains(err.Error(), "Bank lain goes only with a bank account") {
			t.Errorf("%s: message = %q", name, err.Error())
		}
	}

	// Type Lainnya keeps its own pair: an other provider on it is half a Lainnya pair.
	lainnyaAtOtherBank := other(teamA, "Lainnya at Bank lain", "", 0)
	lainnyaAtOtherBank.provider = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_OTHER_BANK

	_, err := create(svc, lainnyaAtOtherBank)
	if code := connectCode(t, err); code != connect.CodeInvalidArgument {
		t.Fatalf("type Lainnya at Bank lain: code = %v, want InvalidArgument", code)
	}

	wantRefusal(t, err, "other_type_provider_pair")

	var count int64

	err = db.Model(&m.FinancialAccount{}).
		Where("team_id = ?", teamA).
		Count(&count).
		Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	if count != 0 {
		t.Fatalf("%d accounts written, want none", count)
	}
}

// bank-and-wallet-offer-other: a *Bank lain* account does everything a bank account does — money goes INTO it, it is
// reconciled, and it takes no Tentukan Rekening (that is only for an unknown account).
func TestFinancialAccountCreate_AnOtherBankIsAnOrdinaryAccount(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mandiri := mustCreate(t, svc, otherBank(teamA, "Mandiri Operasional", "1370000006", 100_000))
	gopay := mustCreate(t, svc, otherWallet(teamA, "GoPay Operasional", "081300000006", 0))
	kas := mustCreate(t, svc, cash(teamA, "Kas", 100_000))

	mustTransfer(t, svc, teamA, kas.GetId(), mandiri.GetId(), 25_000, day(0))
	mustTransfer(t, svc, teamA, mandiri.GetId(), gopay.GetId(), 5_000, day(0))

	_, err := reconcile(svc, teamA, mandiri.GetId(), 120_000, "bank app")
	if err != nil {
		t.Fatalf("reconcile a Bank lain account: %v", err)
	}

	_, err = identify(svc, mandiri.GetId(), bcaIdentity("1370000007", "BCA Operasional"))
	if code := connectCode(t, err); code != connect.CodeFailedPrecondition {
		t.Fatalf("Tentukan Rekening on a Bank lain account: code = %v, want FailedPrecondition", code)
	}

	wantRefusal(t, err, "not_an_unknown_account")
}
