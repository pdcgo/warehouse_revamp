package liability_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1/liabilityv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE BALANCE ACCEPTANCES' SEED — docs/acceptances/balance/credit_limit.md, payment.md and position.md share one `## seed`,
// and their `unittest` givens (credit_limit_acceptance_test.go, payment_acceptance_test.go,
// position_acceptance_test.go) start from it: one test per id (Test<Area>Acceptance_<id>_…), one subtest per role the
// given names, each from a fresh seed in a database of its own.
//
// The WHEN is called as the app serves it: liability_service's register behind the validator and the REAL access
// interceptor, the caller's role resolved in their own team — so a role's run proves the request_policy lets it in as
// well as the handler's answer. What a given sets up before the when (a debt, a payment the other side recorded, a
// limit) is written straight on the service, in-process, as this package's other tests do.

// THE SEED: Selling 1 (owner, admin, CS; Shop 1, Shop 2), Selling 2 (no roles), Warehouse 1 (owner, admin, staff);
// every team holds Account 1 (bank BCA, operational), Account 2 (BNI), Account 3 (ShopeePay) and Account 4 (cash). Ids
// far from every other test's.
const (
	balSelling1   uint64 = 9_196_401
	balSelling2   uint64 = 9_196_402
	balWarehouse1 uint64 = 9_196_403
)

var (
	balSellingOwnerAdmin   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}
	balWarehouseOwnerAdmin = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}
	balWarehouseOwner      = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER}
	balFourManagers        = append(append([]role_basev1.Role{}, balSellingOwnerAdmin...), balWarehouseOwnerAdmin...)

	balSeedRolesHeld = []role_basev1.Role{
		role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS,
		role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF,
	}
)

// balTeamOf is the seed team a role sits in.
func balTeamOf(role role_basev1.Role) uint64 {
	switch role {
	case role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF:
		return balWarehouse1
	}

	return balSelling1
}

// balOtherTeam is the seed's other team for a role: Warehouse 1 for a selling role, Selling 1 for a warehouse role.
func balOtherTeam(role role_basev1.Role) uint64 {
	if balTeamOf(role) == balWarehouse1 {
		return balSelling1
	}

	return balWarehouse1
}

// balPerson is the seed person holding a role — one per role.
func balPerson(role role_basev1.Role) uint64 {
	return 9_196_420 + uint64(role)
}

// balAccount is seed account n (1–4) of a team. Account 1 is the operational one.
func balAccount(team uint64, n uint64) uint64 {
	return team*10 + n
}

// balSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own
// team, and none anywhere else.
type balSeedRoles struct{}

func (balSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range balSeedRolesHeld {
		if balPerson(role) == user && balTeamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (balSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// balAccounts answers the AccountChecker from the seed: each team may name its own four accounts, and nothing else.
type balAccounts struct{}

func (balAccounts) PaymentAccount(_ context.Context, teamID, accountID uint64) (bool, error) {
	n := accountID % 10

	return accountID/10 == teamID && n >= 1 && n <= 4, nil
}

// PaymentAccountLabels names a team's own four seed accounts — "Rekening <id>", number "<id>" — and nothing else.
func (b balAccounts) PaymentAccountLabels(
	ctx context.Context,
	refs []liability_v1.AccountRef,
) (map[liability_v1.AccountRef]liability_v1.AccountLabel, error) {
	out := map[liability_v1.AccountRef]liability_v1.AccountLabel{}

	for _, ref := range refs {
		own, _ := b.PaymentAccount(ctx, ref.TeamID, ref.AccountID)
		if own {
			out[ref] = liability_v1.AccountLabel{
				Name:   fmt.Sprintf("Rekening %d", ref.AccountID),
				Number: fmt.Sprintf("%d", ref.AccountID),
			}
		}
	}

	return out, nil
}

// balNames is team_service's answer for the seed's three teams.
func balNames() *fakeNames {
	return &fakeNames{
		names: map[uint64]string{balSelling1: "Selling 1", balSelling2: "Selling 2", balWarehouse1: "Warehouse 1"},
		facts: map[uint64]liability_v1.TeamFact{
			balSelling1:   {Name: "Selling 1", Code: "SL1", Type: teamv1.TeamType_TEAM_TYPE_SELLING},
			balSelling2:   {Name: "Selling 2", Code: "SL2", Type: teamv1.TeamType_TEAM_TYPE_SELLING},
			balWarehouse1: {Name: "Warehouse 1", Code: "WH1", Type: teamv1.TeamType_TEAM_TYPE_WAREHOUSE},
		},
	}
}

// balWorld is one role's run: the seed in its own database, the app's handler chain, and every seed person's bearer.
type balWorld struct {
	db     *gorm.DB
	svc    *liability_v1.Service
	sent   *recordingSender
	signer *san_auth.Signer

	reads    liabilityv1connect.LiabilityServiceClient
	terms    liabilityv1connect.LiabilityTermsServiceClient
	payments liabilityv1connect.LiabilityPaymentServiceClient

	sourceID uint64 // the next fixture posting's source id
}

func balSeed(t *testing.T) *balWorld {
	t.Helper()

	db := san_testdb.DB(t)
	sent := &recordingSender{}
	svc := liability_v1.NewService(db, sent.send, balAccounts{}, balNames())

	signer := san_auth.NewSigner("balance-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, balSeedRoles{}))

	mux := http.NewServeMux()
	liability_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return &balWorld{
		db:       db,
		svc:      svc,
		sent:     sent,
		signer:   signer,
		reads:    liabilityv1connect.NewLiabilityServiceClient(server.Client(), server.URL),
		terms:    liabilityv1connect.NewLiabilityTermsServiceClient(server.Client(), server.URL),
		payments: liabilityv1connect.NewLiabilityPaymentServiceClient(server.Client(), server.URL),
		sourceID: 9_196_500,
	}
}

// token is a role's person's bearer.
func (w *balWorld) token(t *testing.T, role role_basev1.Role) string {
	t.Helper()

	token, err := w.signer.Sign(&role_basev1.Identity{
		IdentityId:   balPerson(role),
		Username:     fmt.Sprintf("seed-%d", balPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return token
}

// balCall is the RPC as the app serves it, called by the role's person.
func balCall[Req, Res any](
	t *testing.T,
	w *balWorld,
	role role_basev1.Role,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) (*Res, error) {
	t.Helper()

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+w.token(t, role))

	resp, err := rpc(context.Background(), req)
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

// balMust is balCall that fails the test on an error — a refusal of a role the given names is an app bug.
func balMust[Req, Res any](
	t *testing.T,
	w *balWorld,
	role role_basev1.Role,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	res, err := balCall(t, w, role, rpc, msg)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", role, err)
		}

		t.Fatalf("%s: %v", role, err)
	}

	return res
}

// balEachRole runs a given once per role it names, each from a fresh seed.
func balEachRole(t *testing.T, roles []role_basev1.Role, given func(t *testing.T, w *balWorld, role role_basev1.Role)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			given(t, balSeed(t), role)
		})
	}
}

// ── fixture steps, straight on the service ─────────────────────────────────────────────────────────────────────────

// owe posts what `debtor` owes `creditor` — a fee of the given type — as the event that causes it does, in-process.
func (w *balWorld) owe(t *testing.T, debtor, creditor uint64, amount float64, source liability_v1.SourceType) uint64 {
	t.Helper()

	w.sourceID++

	_, err := w.svc.PostEntry(context.Background(), w.db, liability_v1.Posting{
		DebtorTeamID:   debtor,
		CreditorTeamID: creditor,
		Amount:         amount,
		SourceType:     source,
		SourceID:       w.sourceID,
		ActorID:        9_196_499,
	})
	if err != nil {
		t.Fatalf("post %v owed by %d to %d: %v", amount, debtor, creditor, err)
	}

	return w.sourceID
}

// overpaid leaves `creditor` owing `payer` `amount` after an overpayment: the payer owed `amount`, paid twice that, and
// the creditor accepted it — the pair flips, as payment 15 says.
func (w *balWorld) overpaid(t *testing.T, payer, creditor uint64, amount float64) {
	t.Helper()

	w.owe(t, payer, creditor, amount, liability_v1.SourceTypeOrderFee)

	paid := w.recorded(t, payer, creditor, 2*amount)
	w.confirmed(t, creditor, paid.GetId())
}

// recorded is a payment the payer's own people recorded — from its Account 1, with one proof.
func (w *balWorld) recorded(t *testing.T, payer, creditor uint64, amount float64) *liabilityv1.LiabilityPayment {
	t.Helper()

	res, err := w.svc.LiabilityPaymentRecord(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPaymentRecordRequest{
		TeamId:         payer,
		CreditorTeamId: creditor,
		Amount:         amount,
		Note:           "BCA transfer",
		DocumentIds:    []string{fmt.Sprintf("proof-%d-%d", payer, creditor)},
		FromAccountId:  balAccount(payer, 1),
	}))
	if err != nil {
		t.Fatalf("record %v from %d to %d: %v", amount, payer, creditor, err)
	}

	return res.Msg.GetPayment()
}

// confirmed is the creditor accepting a payment into its Account 1.
func (w *balWorld) confirmed(t *testing.T, creditor, paymentID uint64) {
	t.Helper()

	_, err := w.svc.LiabilityPaymentConfirm(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPaymentConfirmRequest{
		TeamId:      creditor,
		PaymentId:   paymentID,
		ToAccountId: balAccount(creditor, 1),
	}))
	if err != nil {
		t.Fatalf("confirm payment %d as %d: %v", paymentID, creditor, err)
	}
}

// asked is the creditor's request that the debtor pay.
func (w *balWorld) asked(t *testing.T, creditor, debtor uint64) {
	t.Helper()

	_, err := askToPay(w.svc, creditor, debtor)
	if err != nil {
		t.Fatalf("%d asks %d to pay: %v", creditor, debtor, err)
	}
}

// limit sets a creditor's credit limit on a debtor (0 = the creditor's default row; nil = no limit).
func (w *balWorld) limit(t *testing.T, creditor, debtor uint64, limit *float64) {
	t.Helper()

	_, err := w.svc.LiabilityTermsSet(context.Background(), connect.NewRequest(&liabilityv1.LiabilityTermsSetRequest{
		TeamId:         creditor,
		CounterpartyId: debtor,
		CreditLimit:    limit,
	}))
	if err != nil {
		t.Fatalf("set %d's limit on %d: %v", creditor, debtor, err)
	}
}

// ── reads, straight on the service — the other side's view, read by no role of the given ──────────────────────────

// balance is the signed balance of `team` toward `counterparty` (positive: they owe team), 0 when the pair never moved.
func (w *balWorld) balance(t *testing.T, team, counterparty uint64) float64 {
	t.Helper()

	var got []float64

	err := w.db.
		Raw("SELECT balance FROM liability_balances WHERE team_id = ? AND counterparty_id = ?", team, counterparty).
		Scan(&got).
		Error
	if err != nil {
		t.Fatalf("read the balance of %d toward %d: %v", team, counterparty, err)
	}

	if len(got) == 0 {
		return 0
	}

	return got[0]
}

// ledgerRows is how many ledger legs the pair holds.
func (w *balWorld) ledgerRows(t *testing.T, team, counterparty uint64) int64 {
	t.Helper()

	var n int64

	err := w.db.
		Raw("SELECT COUNT(*) FROM liability_logs WHERE team_id = ? AND counterparty_id = ?", team, counterparty).
		Scan(&n).
		Error
	if err != nil {
		t.Fatalf("count the ledger of %d toward %d: %v", team, counterparty, err)
	}

	return n
}

// paymentsOf is a team's payments as its own list reads them (straight on the service).
func (w *balWorld) paymentsOf(t *testing.T, team uint64, filter *liabilityv1.LiabilityPaymentListFilter) []*liabilityv1.LiabilityPayment {
	t.Helper()

	res, err := w.svc.LiabilityPaymentList(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPaymentListRequest{
		TeamId: team,
		Filter: filter,
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("payments of %d: %v", team, err)
	}

	return paymentRows(res.Msg)
}

// positionOf is `team`'s pair row toward `counterparty` as its own list reads it (straight on the service), nil when
// the list holds none.
func (w *balWorld) positionOf(t *testing.T, team, counterparty uint64) *liabilityv1.LiabilityPosition {
	t.Helper()

	for _, p := range positionRows(positions(t, w.svc, team, false)) {
		if p.GetCounterpartyId() == counterparty {
			return p
		}
	}

	return nil
}

// balPage is the first page every list given reads.
func balPage() *commonv1.CommonPagination {
	return &commonv1.CommonPagination{Page: 1, Limit: 50}
}

func balRupiah(v float64) *float64 { return &v }

// balPolicyCase is one role's expected answer from a request_policy: admitted, or refused before the handler.
type balPolicyCase struct {
	role  role_basev1.Role
	admit bool
}

// balAdmits calls one RPC as each role, for the role's own team, and says whether the policy let it through: a
// refusal is PermissionDenied; any other answer (the handler's own, a not-found) means the role was admitted.
func balAdmits[Req, Res any](
	t *testing.T,
	what string,
	cases []balPolicyCase,
	rpc func(w *balWorld) func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg func(team uint64) *Req,
) {
	t.Helper()

	for _, c := range cases {
		// Each role in a subtest of its own: its seed's transaction rolls back before the next role's writes the same keys.
		t.Run(what+"/"+c.role.String(), func(t *testing.T) {
			w := balSeed(t)
			_, err := balCall(t, w, c.role, rpc(w), msg(balTeamOf(c.role)))

			refused := connect.CodeOf(err) == connect.CodePermissionDenied
			if refused == c.admit {
				t.Errorf("%s as %s: answered %v — want admitted %v", what, c.role, err, c.admit)
			}

			// A team acts on its own rows only: the same call scoped to the seed's other team is refused, whatever the role.
			_, err = balCall(t, w, c.role, rpc(w), msg(balOtherTeam(c.role)))
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s as %s for the other team: answered %v — want permission_denied", what, c.role, err)
			}
		})
	}
}
