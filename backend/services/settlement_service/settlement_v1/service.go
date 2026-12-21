// Package settlement_v1 implements the ledger of WHAT THE MARKETPLACE PAYS US for an order.
//
// ⚠ NOT `liability_service`, which is what TEAMS OWE EACH OTHER. That service held this name until it
// was renamed to make room for this one, and the two are still easy to confuse: both are order-aware
// ledgers with a state projection. The difference is who the counterparty is — a marketplace here, a
// team there — and only this one is allowed to never balance.
//
// THE ONE IDEA. `initial_total` is a frozen copy of `order.platform_total`: what the buyer actually
// paid, a FACT. The running balance is therefore not drift from a guess, it is exactly how much of
// what the buyer paid never reached us — the platform's take, which the platform never itemises.
//
// ⚠ THE BALANCE NEVER REACHES ZERO AND MUST NOT BE PRESENTED AS IF IT SHOULD. There is no `settled`
// flag and no outstanding figure anywhere in this package.
package settlement_v1

import (
	"context"
	"errors"
	"math"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
)

type Service struct {
	db *gorm.DB

	// Where a committed log row is announced (`SettlementLogPosted`). Settlement does not know who
	// listens — its own fold does, and the Financial Ledger will.
	events event_source.EventSender

	// What AnalyticReplayCompute seeks and reads the retention of.
	broker ReplayBroker

	// Who an imported shop row counts for — the shop's primary CS, asked of the shop before the write
	// (#settlement-asks-the-shop-for-its-primary-cs). Settlement's one call into another service.
	shops ShopPrimary

	// Where the order learns its account OPENED — orders.settlement_opened_at, stamped at the first `initial_total`
	// (a-missing-account-is-found-by-its-opened-at). The order's own row, so the order service writes it.
	opened OrderOpenedMarker

	// The statement a shop row came from — the importer's line, asked in-process (shop_entry_sources.go).
	statements StatementSources

	// Who posted or uploaded a shop row, by name — the user read, in-process.
	users UserNames
}

// compile-time proof Service serves every proto service. One implementation behind four, exactly as
// liability_v1 and selling_v1 do — the split is about WHEN each can be mounted and who may call it.
var (
	_ settlementv1connect.SettlementServiceHandler                    = (*Service)(nil)
	_ settlementv1connect.SettlementWriteServiceHandler               = (*Service)(nil)
	_ settlementv1connect.SettlementAnalyticServiceHandler            = (*Service)(nil)
	_ settlementv1connect.SettlementAnalyticMaintenanceServiceHandler = (*Service)(nil)
)

func NewService(
	db *gorm.DB,
	events event_source.EventSender,
	broker ReplayBroker,
	shops ShopPrimary,
	opened OrderOpenedMarker,
	statements StatementSources,
	users UserNames,
) *Service {
	// A nil sender would panic on the first post. EmptySender still VALIDATES the event, so a malformed
	// one is caught with no broker in sight — the right default for tests and a local run.
	if events == nil {
		events = event_source.EmptySender
	}

	// With no broker every replay is REFUSED, never faked.
	if broker == nil {
		broker = noReplayBroker{}
	}

	// With no shop to ask, an imported shop row is REFUSED rather than counted for the wrong person.
	if shops == nil {
		shops = noShopPrimary{}
	}

	// With no order service to tell, an opening is not stamped — a test's settlement, or a binary with no orders.
	if opened == nil {
		opened = noOrderOpened{}
	}

	// With no importer, no row names a statement; with no user service, a name falls back to the id on the screen.
	if statements == nil {
		statements = noStatementSources{}
	}

	if users == nil {
		users = noUserNames{}
	}

	return &Service{
		db:         db,
		events:     events,
		broker:     broker,
		shops:      shops,
		opened:     opened,
		statements: statements,
		users:      users,
	}
}

const dateLayout = "2006-01-02"

// dbError keeps the mapping in one place, as every other service here does.
func dbError(err error) error {
	return connect.NewError(connect.CodeInternal, err)
}

var (
	errBadDate = connect.NewError(connect.CodeInvalidArgument, errors.New("date must be YYYY-MM-DD"))

	// ⚠ THE ONE RULE THE DATA ENFORCES. A cancel zeroes the sale of an order the order service still
	// believes is live, so a person must never be able to post one — the legitimate human need ("the
	// sale figure is wrong") is served by reverse-then-repost instead.
	errCancelNotMachine = connect.NewError(
		connect.CodePermissionDenied,
		errors.New("initial_total_cancel may only be posted by order_service"),
	)

	// ⚠ A DEDUCTION AND ITS SOURCE GO TOGETHER (the-create-deductions-are-sourced-order-create-deduction): the order's
	// placement posts the marketplace's deductions, one `deduction` row each under `order_create_deduction`, and its
	// cancel reverses them under the same source. A deduction from any other source — a person, a file — would be a
	// figure the marketplace never named at the order's creation; that source carrying any other type would hide a
	// payout or a fee under the placement's name. Either is refused.
	errDeductionNotOrderCreate = connect.NewError(
		connect.CodePermissionDenied,
		errors.New("deduction is posted only by the order's placement, source order_create_deduction, which posts nothing else"),
	)

	// The source itself is the placement's alone (an-order-carries-its-marketplace-deductions): SettlementPost refuses
	// it from every caller, whatever the type — a deduction, its reversal, or anything else named under it.
	errCreateDeductionNotOnTheWire = connect.NewError(
		connect.CodePermissionDenied,
		errors.New("order_create_deduction is posted only by the order's placement and its cancel, never through SettlementPost"),
	)

	errWrongTeam = connect.NewError(
		connect.CodePermissionDenied,
		errors.New("this order's settlement belongs to another team"),
	)

	errNoAccount = connect.NewError(
		connect.CodeNotFound,
		errors.New("this order has no settlement account"),
	)

	// The shop is set on the account by the FIRST post, and moved only when the order's shop is fixed
	// (MoveOrderShop, an-orders-shop-is-fixed-and-counted-on-the-day). A post naming another shop is a
	// caller with the wrong order — or an old shop's line arriving after the fix.
	errWrongShop = connect.NewError(
		connect.CodeInvalidArgument,
		errors.New("this order's settlement belongs to another shop"),
	)

	// A reversal points backwards at a row of the same order. An append-only ledger cannot repair a
	// dangling pointer later, so it is refused at write time.
	errReversesUnknown = connect.NewError(
		connect.CodeInvalidArgument,
		errors.New("reverses_id names no entry on this order"),
	)

	// `unique_id` is unique across the WHOLE log, not per order (#00002). So a key that already
	// belongs to a DIFFERENT account — another order, or another shop's row — is a caller whose
	// recipe does not identify what it is recording, and it must be told, because the alternative is
	// worse than an error: the idempotency check would return that other account's entry as "already
	// written", and the caller would read a success carrying a row it has never seen
	// (#a-key-held-by-another-account-is-refused).
	errUniqueIDTaken = connect.NewError(
		connect.CodeInvalidArgument,
		errors.New("unique_id already names an entry on another account"),
	)

	// THE GRAIN IS DECIDED BY THE TYPE (#an-entry-names-an-order-or-a-shop). Both directions are
	// refused because each produces a row nothing can read correctly — a sale with no account to open,
	// or a shop-wide repair filed against one arbitrary order whose balance it then moves.
	errInitialNeedsOrder = connect.NewError(
		connect.CodeInvalidArgument,
		errors.New("initial_total and initial_total_cancel must name an order"),
	)

	// A deduction is a line of ONE order's payout (an-order-carries-its-marketplace-deductions) — a shop row of it would
	// have no estimate to narrow.
	errDeductionNeedsOrder = connect.NewError(
		connect.CodeInvalidArgument,
		errors.New("deduction must name an order"),
	)

	errAdjustmentIsShopWide = connect.NewError(
		connect.CodeInvalidArgument,
		errors.New("system_adjustment is shop-addressed and must not name an order"),
	)

	// ⚠ A SECOND LIVE SALE ADDS RATHER THAN REPLACES (#initial-total-is-postable-by-cs-and-owners). The
	// form hides the option once a sale is live, but that is a convenience — manual posting is the REPAIR
	// path (#a-missing-account-is-fixed-by-hand), so the account itself must refuse. Reverse the live
	// sale first, then post the corrected one.
	errSaleAlreadyOpen = connect.NewError(
		connect.CodeFailedPrecondition,
		errors.New("this order already has a live initial_total — reverse it before posting another"),
	)

	// THE SALE IS NOT A TEAM ADMIN'S TO AUTHOR (#initial-total-is-postable-by-cs-and-owners): root, the
	// administrator, the selling owner and CS may type an `initial_total`; the selling admin may post every other
	// type, and reverse any row, but not add a sale figure.
	errSaleNotTeamAdmins = connect.NewError(
		connect.CodePermissionDenied,
		errors.New("a team admin cannot add an initial_total (the sale estimate) — the owner or customer service records it"),
	)

	// A cancel undoes the LIVE sale and can never undo more than it, or the live sale goes negative and
	// every screen reads the order as having sold for less than nothing.
	errCancelExceedsSale = connect.NewError(
		connect.CodeFailedPrecondition,
		errors.New("initial_total_cancel exceeds this order's live sale"),
	)

	// A change that is not a number cannot be frozen to a rupiah. The wire refuses it (double.finite); this holds an
	// in-process caller — an order event, the importer — to the same.
	errChangeNotFinite = connect.NewError(
		connect.CodeInvalidArgument,
		errors.New("change must be a finite amount of rupiah"),
	)

	// A ROW IS REVERSED ONCE (a-shop-entry-reverses-inline: "a row already reversed shows so and offers no second
	// Reverse"). Checked under the account's lock, so two reversals at once cannot both find it unreversed.
	errAlreadyReversed = connect.NewError(
		connect.CodeFailedPrecondition,
		errors.New("this entry is already reversed"),
	)

	// A reversal POSTS THE NEGATION, SAME settlement_type (a-correction-is-a-new-row) — anything else is a new entry
	// pretending to undo an old one.
	errReversalNotOpposite = connect.NewError(
		connect.CodeInvalidArgument,
		errors.New("a reversal must carry the reversed entry's type and the opposite amount"),
	)

	errUnknownType   = errors.New("unknown settlement_type")
	errUnknownSource = errors.New("unknown source_type")
)

// parseDate is deliberate about its error: the proto's regex has already run in production, but a
// handler called directly (a CLI command, a unit test) has no validation interceptor in front of it.
// parseJakartaDay is a day as the instant it starts at — Jakarta midnight — for a bound on a TIMESTAMPTZ column.
func parseJakartaDay(raw string) (time.Time, error) {
	t, err := time.ParseInLocation(dateLayout, raw, jakarta)
	if err != nil {
		return time.Time{}, errBadDate
	}

	return t, nil
}

func parseDate(raw string) (time.Time, error) {
	t, err := time.Parse(dateLayout, raw)
	if err != nil {
		return time.Time{}, errBadDate
	}

	return t, nil
}

// actorFrom pulls the acting user's id from the request identity.
//
// 0 if somehow absent. The row records WHO, but a missing actor must not fail a settlement figure
// somebody is trying to record — a blank name on a real number beats losing the number. Same
// judgement as expense_service.
func actorFrom(ctx context.Context) uint64 {
	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return 0
	}

	return identity.GetIdentityId()
}

// overrideFrom is whether actorFrom is Root or the Administrator posting inside a team they hold no role in — through
// the root-team bypass, not a membership (an-override-is-stamped-in-every-service). Stamped beside the actor on the
// row it writes.
func overrideFrom(ctx context.Context) bool {
	return san_auth.IsOverride(ctx)
}

func totalPages(total int64, limit uint32) uint32 {
	if limit == 0 {
		return 0
	}

	return uint32(math.Ceil(float64(total) / float64(limit)))
}
