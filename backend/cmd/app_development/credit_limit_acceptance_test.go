package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1/liabilityv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	financial_account_service "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	selling_service "github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE CREDIT LIMIT'S `integration` ACCEPTANCE GIVENS — docs/acceptances/balance/credit_limit.md 4, 7, 8, 12, one test per
// id (TestCreditLimitAcceptance_<id>_…), one subtest per role the given names. Its `unittest` givens are liability's
// own: backend/services/liability_service/liability_v1/credit_limit_acceptance_test.go.
//
// They live here, at the composition root, because their thens are the selling team's NEXT ORDER: selling_service's
// OrderCreate asks liability_service's CheckCredit through NewCreditChecker (credit_checker.go) — an in-process hop with
// no event between them, which only this package wires. payment_acceptance_test.go beside it runs payment.md's
// `integration` givens on the same world (balanceSeed).
//
// Every WHEN — and every act of the given that a person does (a payment recorded, accepted) — is called as the app
// serves it: liability's, financial_account's and selling's registers behind the validator and the REAL access
// interceptor on one server, the services wired as wire_gen.go wires them for these RPCs (the credit check through
// NewCreditChecker, the payment's accounts asked through NewLiabilityAccountChecker under the caller's bearer); each
// person's role resolved in their own team. What no person does — the debt itself, posted by the event that causes it —
// is written straight on liability, in-process.

// THE SEED (the balance files' ## seed): Selling 1 (owner, admin, CS; Shop 1) and Warehouse 1 (owner, admin, staff),
// each holding Account 1 (bank BCA, operational) at Rp 0; Warehouse 1 holds 10 of Product 1 for Selling 1. Ids far
// from every other test's.
const (
	baSelling1   uint64 = 9_196_601
	baWarehouse1 uint64 = 9_196_603
	baProduct1   uint64 = 9_196_611
)

var (
	baSellingAll          = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	baWarehouseOwnerAdmin = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}
	baWarehouseOwner      = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER}
	baSeedHeld            = []role_basev1.Role{
		role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS,
		role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF,
	}
)

// baTeamOf is the seed team a role sits in.
func baTeamOf(role role_basev1.Role) uint64 {
	switch role {
	case role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF:
		return baWarehouse1
	}

	return baSelling1
}

// baPerson is the seed person holding a role — one per role.
func baPerson(role role_basev1.Role) uint64 {
	return 9_196_620 + uint64(role)
}

// baSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own
// team, and none anywhere else.
type baSeedRoles struct{}

func (baSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range baSeedHeld {
		if baPerson(role) == user && baTeamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (baSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// baSender keeps what liability publishes — after the library's own validation — so a test can deliver it to its
// consumer the way Pub/Sub's push does.
type baSender struct {
	sent []*eventsv1.Event
}

func (s *baSender) send(ctx context.Context, identity *role_basev1.Identity, event *eventsv1.Event) error {
	err := event_source.EmptySender(ctx, identity, event)
	if err != nil {
		return err
	}

	s.sent = append(s.sent, event)

	return nil
}

// balanceWorld is one run: the seed in its own database, the app's handler chain on a server, and the seed's ids.
type balanceWorld struct {
	db        *gorm.DB
	mux       *http.ServeMux
	signer    *san_auth.Signer
	liability *liability_v1.Service
	accounts  *financial_account_v1.Service
	sent      *baSender

	terms        liabilityv1connect.LiabilityTermsServiceClient
	payments     liabilityv1connect.LiabilityPaymentServiceClient
	orders       sellingv1connect.OrderServiceClient
	moneyClients financial_accountv1connect.FinancialAccountServiceClient
	moneyMetrics financial_accountv1connect.FinancialAccountAnalyticServiceClient

	shop     uint64
	account1 map[uint64]uint64 // team → its Account 1
	sourceID uint64
}

func balanceSeed(t *testing.T) *balanceWorld {
	t.Helper()

	db := san_testdb.DB(t)

	signer := san_auth.NewSigner("balance-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, baSeedRoles{}))

	mux := http.NewServeMux()
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	// As wire_gen.go wires them for these RPCs: liability asks the accounts through NewLiabilityAccountChecker over the
	// API under the caller's bearer, selling asks liability's CheckCredit through NewCreditChecker, the order takes
	// its stock through NewStockPicker.
	moneyForLiability := financial_accountv1connect.NewFinancialAccountServiceClient(server.Client(), server.URL,
		connect.WithInterceptors(san_auth.ForwardBearer()))
	sent := &baSender{}
	liability := liability_v1.NewService(db, sent.send, NewLiabilityAccountChecker(moneyForLiability), nil)
	accounts := financial_account_v1.NewService(db, nil, nil, nil)
	inventory := inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	selling := selling_v1.NewService(db, NewStockPicker(inventory), nil, nil, NewCreditChecker(liability), runsEveryShop{},
		nil, nil, nil, nil, nil)

	liability_service.NewRegister(mux, liability, chain)()
	financial_account_service.NewRegister(mux, accounts, chain)()
	selling_service.NewRegister(mux, selling, selling_v1.NewAnalytic(db, nil), chain)()

	w := &balanceWorld{
		db:           db,
		mux:          mux,
		signer:       signer,
		liability:    liability,
		accounts:     accounts,
		sent:         sent,
		terms:        liabilityv1connect.NewLiabilityTermsServiceClient(server.Client(), server.URL),
		payments:     liabilityv1connect.NewLiabilityPaymentServiceClient(server.Client(), server.URL),
		orders:       sellingv1connect.NewOrderServiceClient(server.Client(), server.URL),
		moneyClients: financial_accountv1connect.NewFinancialAccountServiceClient(server.Client(), server.URL),
		moneyMetrics: financial_accountv1connect.NewFinancialAccountAnalyticServiceClient(server.Client(), server.URL),
		account1:     map[uint64]uint64{},
		sourceID:     9_196_700,
	}

	opener := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: baPerson(role_basev1.Role_ROLE_SELLING_OWNER)})
	today := time.Now().In(time.FixedZone("WIB", 7*60*60)).Format("2006-01-02")

	for _, team := range []uint64{baSelling1, baWarehouse1} {
		created, err := accounts.FinancialAccountCreate(opener, connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
			TeamId:        team,
			Type:          financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT,
			Provider:      financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA,
			Name:          "Account 1",
			AccountNumber: fmt.Sprintf("%d01", team),
			OpeningOn:     today,
		}))
		if err != nil {
			t.Fatalf("seed Account 1 of %d: %v", team, err)
		}

		w.account1[team] = created.Msg.GetAccount().GetId()

		_, err = accounts.FinancialAccountOperationalSet(opener, connect.NewRequest(&financial_accountv1.FinancialAccountOperationalSetRequest{
			TeamId: team, AccountId: w.account1[team], Operational: true,
		}))
		if err != nil {
			t.Fatalf("mark Account 1 of %d operational: %v", team, err)
		}
	}

	stockForPicker(t, inventory, baSelling1, baWarehouse1, baProduct1, 10)
	w.shop = shopForOrders(t, db, baSelling1, baWarehouse1)

	return w
}

// baEachRole runs a given once per role it names, each from a fresh seed.
func baEachRole(t *testing.T, roles []role_basev1.Role, given func(t *testing.T, w *balanceWorld, role role_basev1.Role)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			given(t, balanceSeed(t), role)
		})
	}
}

// baCall is the RPC as the app serves it, called by the role's person.
func baCall[Req, Res any](
	t *testing.T,
	w *balanceWorld,
	role role_basev1.Role,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) (*Res, error) {
	t.Helper()

	token, err := w.signer.Sign(&role_basev1.Identity{
		IdentityId:   baPerson(role),
		Username:     fmt.Sprintf("seed-%d", baPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	resp, err := rpc(context.Background(), req)
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

// baMust is baCall that fails the test on an error — a refusal of a role the given names is an app bug.
func baMust[Req, Res any](
	t *testing.T,
	w *balanceWorld,
	role role_basev1.Role,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	res, err := baCall(t, w, role, rpc, msg)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", role, err)
		}

		t.Fatalf("%s: %v", role, err)
	}

	return res
}

// ── the given's acts ───────────────────────────────────────────────────────────────────────────────────────────────

// owes posts Selling 1's debt to Warehouse 1 — its order fee, posted by the order's event — in-process.
func (w *balanceWorld) owes(t *testing.T, amount float64) {
	t.Helper()

	w.sourceID++

	_, err := w.liability.PostEntry(context.Background(), w.db, liability_v1.Posting{
		DebtorTeamID:   baSelling1,
		CreditorTeamID: baWarehouse1,
		Amount:         amount,
		SourceType:     liability_v1.SourceTypeOrderFee,
		SourceID:       w.sourceID,
		ActorID:        baPerson(role_basev1.Role_ROLE_SELLING_OWNER),
	})
	if err != nil {
		t.Fatalf("Selling 1 owes %v: %v", amount, err)
	}
}

// setLimit is Warehouse 1's LiabilityTermsSet on Selling 1, as the role calls it (nil = no limit).
func (w *balanceWorld) setLimit(t *testing.T, role role_basev1.Role, limit *float64) {
	t.Helper()

	baMust(t, w, role, w.terms.LiabilityTermsSet, &liabilityv1.LiabilityTermsSetRequest{
		TeamId:         baWarehouse1,
		CounterpartyId: baSelling1,
		CreditLimit:    limit,
	})
}

// pays is Selling 1's owner recording a payment to Warehouse 1 from its Account 1, with one proof — pending.
func (w *balanceWorld) pays(t *testing.T, amount float64) *liabilityv1.LiabilityPayment {
	t.Helper()

	return baMust(t, w, role_basev1.Role_ROLE_SELLING_OWNER, w.payments.LiabilityPaymentRecord,
		&liabilityv1.LiabilityPaymentRecordRequest{
			TeamId:         baSelling1,
			CreditorTeamId: baWarehouse1,
			Amount:         amount,
			Note:           "BCA transfer",
			DocumentIds:    []string{"proof-1"},
			FromAccountId:  w.account1[baSelling1],
		}).GetPayment()
}

// accepts is Warehouse 1's LiabilityPaymentConfirm into its Account 1, as the role calls it.
func (w *balanceWorld) accepts(t *testing.T, role role_basev1.Role, paymentID uint64) *liabilityv1.LiabilityPayment {
	t.Helper()

	return baMust(t, w, role, w.payments.LiabilityPaymentConfirm, &liabilityv1.LiabilityPaymentConfirmRequest{
		TeamId:      baWarehouse1,
		PaymentId:   paymentID,
		ToAccountId: w.account1[baWarehouse1],
	}).GetPayment()
}

// order is Selling 1's next order of 1 × Product 1 from Warehouse 1, as the role creates it.
func (w *balanceWorld) order(t *testing.T, role role_basev1.Role) error {
	t.Helper()

	_, err := baCall(t, w, role, w.orders.OrderCreate, &sellingv1.OrderCreateRequest{
		ShipmentChannelId:     testShipmentChannelID,
		IdempotencyKey:        newOrderKey(),
		OrderExternalRefId:    newOrderKey(),
		TeamId:                baSelling1,
		ShopId:                w.shop,
		WarehouseId:           baWarehouse1,
		CustomerName:          "Budi",
		PlatformCreatedAtUnix: time.Now().Add(-time.Hour).Unix(),
		PlatformTotal:         40_000,
		Items:                 []*sellingv1.OrderItem{{ProductId: baProduct1, ProductCode: "P1", Name: "Product 1", Quantity: 1}},
	})
	if connect.CodeOf(err) == connect.CodePermissionDenied {
		t.Fatalf("APP BUG — %s is refused OrderCreate: %v", role, err)
	}

	return err
}

// orderPasses says the team can create orders with Warehouse 1.
func (w *balanceWorld) orderPasses(t *testing.T, role role_basev1.Role, when string) {
	t.Helper()

	err := w.order(t, role)
	if err != nil {
		t.Fatalf("%s: %s's order was refused: %v — want it created", when, role, err)
	}
}

// orderRefusedByTheLimit says the team cannot create orders with Warehouse 1: refused by its credit limit, naming the
// debt and the limit.
func (w *balanceWorld) orderRefusedByTheLimit(t *testing.T, role role_basev1.Role, when string, debt, limit string) {
	t.Helper()

	err := w.order(t, role)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), "credit limit reached") {
		t.Fatalf("%s: %s's order answered %v — want it refused by the credit limit", when, role, err)
	}

	if !strings.Contains(err.Error(), debt+" owed of a "+limit+" limit") {
		t.Errorf("%s: the refusal reads %q — want it to name %s owed of a %s limit", when, err.Error(), debt, limit)
	}
}

func baRupiah(v float64) *float64 { return &v }

// 4 — warehouse:owner wants to cap a team's debt (Selling 1 owes us Rp 50.000 · limit Rp 0), calls
// LiabilityTermsSet → the team cannot create orders with this warehouse.
func TestCreditLimitAcceptance_4_ALimitOfZeroStopsTheNextOrder(t *testing.T) {
	baEachRole(t, baWarehouseOwner, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 50_000)
		w.orderPasses(t, role_basev1.Role_ROLE_SELLING_OWNER, "before the limit")

		w.setLimit(t, role, baRupiah(0))

		w.orderRefusedByTheLimit(t, role_basev1.Role_ROLE_SELLING_OWNER, "at limit Rp 0", "Rp 50.000", "Rp 0")
	})
}

// 7 — warehouse:owner wants to cap a team's debt (Selling 1 owes us Rp 100.000, at limit Rp 100.000 · limit raised to
// Rp 200.000), calls LiabilityTermsSet → the team can create orders again.
func TestCreditLimitAcceptance_7_ARaisedLimitLetsOrdersThrough(t *testing.T) {
	baEachRole(t, baWarehouseOwner, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 100_000)
		w.setLimit(t, role, baRupiah(100_000))
		w.orderRefusedByTheLimit(t, role_basev1.Role_ROLE_SELLING_OWNER, "at the limit", "Rp 100.000", "Rp 100.000")

		w.setLimit(t, role, baRupiah(200_000))

		w.orderPasses(t, role_basev1.Role_ROLE_SELLING_OWNER, "after the raise to Rp 200.000")
	})
}

// 8 — warehouse:owner wants to cap a team's debt (Selling 1 owes us Rp 80.000 · limit lowered to Rp 50.000, below the
// debt), calls LiabilityTermsSet → the team cannot create orders with this warehouse.
func TestCreditLimitAcceptance_8_ALimitLoweredBelowTheDebtStopsOrders(t *testing.T) {
	baEachRole(t, baWarehouseOwner, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 80_000)
		w.setLimit(t, role, baRupiah(100_000))
		w.orderPasses(t, role_basev1.Role_ROLE_SELLING_OWNER, "under the Rp 100.000 limit")

		w.setLimit(t, role, baRupiah(50_000))

		w.orderRefusedByTheLimit(t, role_basev1.Role_ROLE_SELLING_OWNER, "after lowering to Rp 50.000", "Rp 80.000",
			"Rp 50.000")
	})
}

// 12 — selling:all wants to create an order (debt to Warehouse 1 Rp 100.000 at limit Rp 100.000 · payment Rp 100.000
// pending), calls OrderCreate → order refused until the payment is confirmed. Warehouse 1's owner accepts it between
// the two orders.
func TestCreditLimitAcceptance_12_APendingPaymentDoesNotLiftTheLimit(t *testing.T) {
	baEachRole(t, baSellingAll, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 100_000)
		w.setLimit(t, role_basev1.Role_ROLE_WAREHOUSE_OWNER, baRupiah(100_000))
		paid := w.pays(t, 100_000)

		w.orderRefusedByTheLimit(t, role, "while the payment is pending", "Rp 100.000", "Rp 100.000")

		w.accepts(t, role_basev1.Role_ROLE_WAREHOUSE_OWNER, paid.GetId())

		w.orderPasses(t, role, "once the payment is confirmed")
	})
}
