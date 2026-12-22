package settlement_v1

import (
	"context"
	"errors"
	"math"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
)

// SettlementPost appends one row to an order's ledger and re-projects the account.
//
// ⚠ IT IS IDEMPOTENT, and that is the whole reason all three writers share one RPC. Every one of them
// retries for a different reason — the importer re-imports an overlapping statement, a person
// double-submits the form, and `order_service` retries a cancel across a network timeout. The last is
// the dangerous one: a retried cancel landing on a fresh key would CREDIT THE ACCOUNT TWICE. Settling
// that in three separate RPCs would be settling it three times, which is how two of them end up wrong.
func (s *Service) SettlementPost(
	ctx context.Context,
	req *connect.Request[settlementv1.SettlementPostRequest],
) (*connect.Response[settlementv1.SettlementPostResponse], error) {
	msg := req.Msg

	// ⚠ A TEAM ADMIN MAY NOT ADD THE SALE (#initial-total-is-postable-by-cs-and-owners). The policy lets the selling
	// admin in for every other type, so the one type it may not author is refused here, by the caller's role in the
	// scoped team — a narrowing the proto has no words for. A REVERSAL of a sale stays open to the admin, as every
	// reversal is (the undo, not a new figure). The order's own opening row never comes through this door: it is
	// posted in-process (openSale → PostEntry), so no caller role is read for it.
	if msg.GetSettlementType() == settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL &&
		msg.GetReversesId() == 0 &&
		san_auth.GetCallerRole(ctx) == role_basev1.Role_ROLE_SELLING_ADMIN {
		return nil, errSaleNotTeamAdmins
	}

	// ⚠ NOBODY POSTS UNDER `order_create_deduction` ON THE WIRE (an-order-carries-its-marketplace-deductions): the
	// order's placement posts its deductions in-process (OrderSaleHandler → PostEntry), and its cancel reverses them the
	// same way — so a row of that source typed by a person or sent by any caller is refused here, before the pair guard
	// in postEntry, whatever its type. A reversal by hand too: what the marketplace named at the order's creation is
	// read once, and a later change shows as the payout's gap, never as an edit of the deduction.
	if msg.GetSourceType() == settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION {
		return nil, errCreateDeductionNotOnTheWire
	}

	result, err := s.postEntry(ctx, PostInput{
		TeamID:          msg.GetTeamId(),
		OrderID:         msg.GetOrderId(),
		ShopID:          msg.GetShopId(),
		UniqueID:        msg.GetUniqueId(),
		SettlementType:  msg.GetSettlementType(),
		SourceType:      msg.GetSourceType(),
		Change:          msg.GetChange(),
		OccurredOn:      msg.GetOccurredOn(),
		ReversesID:      msg.GetReversesId(),
		Note:            msg.GetNote(),
		ActorID:         actorFrom(ctx),
		IsOverride:      overrideFrom(ctx),
		CreatedByUserID: msg.GetCreatedByUserId(),
	}, postOptions{})
	if err != nil {
		return nil, err
	}

	res := &settlementv1.SettlementPostResponse{
		Entry:   entryToProto(&result.Entry, ""),
		Created: result.Created,
	}

	// ⚠ LEFT UNSET for a shop-addressed row: there is no per-order account to return, and an empty
	// OrderSettlement would read as an account whose every figure is 0. The row's own running positions
	// are on the entry either way — `order_balance` (unset on a shop row) and `shop_balance`.
	if result.State != nil {
		res.Settlement = settlementToProto(result.State)
	}

	return connect.NewResponse(res), nil
}

// PostInput is the domain shape of a posting, free of the wire type.
//
// It exists so `order_service` can post IN-PROCESS on order create and cancel without building a
// Connect request and without a network hop to itself — the same reason liability_service's
// `PostEntry` is a domain function. The RPC above is one caller of it, not the only path in.
type PostInput struct {
	TeamID         uint64
	OrderID        uint64
	ShopID         uint64
	UniqueID       string
	SettlementType settlementv1.SettlementType
	SourceType     settlementv1.SourceType
	// Signed rupiah, stored exact as it posts — never rounded (the-backend-never-rounds-money).
	Change     float64
	OccurredOn string
	ReversesID uint64
	Note       string
	ActorID    uint64

	// Whether ActorID posted from outside the team (an-override-is-stamped-in-every-service) — set by SettlementPost
	// from the request's resolved role, and by an order event's post from the event's `actor_is_override`: that row
	// names the order's actor, so it carries that act's flag.
	IsOverride bool

	// Who created the order. Stamped onto the account ONLY by the post that opens it, and ignored by
	// every later one (#the-creator-is-stamped-on-the-state-row).
	CreatedByUserID uint64
}

// CancelInput is an order cancel, as `order_service` posts it.
//
// It carries NO amount, on purpose. A cancel undoes the LIVE sale (#cancel-zeroes-the-live-sale), and
// the live sale is what the account holds right now — not what the order said at placement. If a person
// reversed a wrong sale and reposted the right one, an amount taken from the order would cancel the
// wrong figure. So the amount is read from the account, under its lock.
type CancelInput struct {
	TeamID  uint64
	ShopID  uint64
	OrderID uint64

	// Derived by the caller from the order and the ACT's date (#the-cancel-key-is-order-plus-act-date).
	UniqueID string

	// YYYY-MM-DD — the day the cancel happened.
	OccurredOn string

	ActorID uint64
	// Whether the CANCEL was an override (an-override-is-stamped-in-every-service), from the event beside its actor.
	IsOverride bool
	Note       string
}

// ErrNothingToCancel is a cancel against an account with no live sale — one that never opened (an
// order with no platform total, a failed opening post) or was already zeroed by hand.
//
// Exported because it is a NORMAL answer for the one caller that posts cancels: there is nothing to
// undo, and the order's own cancel has already committed.
var ErrNothingToCancel = connect.NewError(
	connect.CodeFailedPrecondition,
	errors.New("this order has no live sale to cancel"),
)

type PostResult struct {
	Entry settlement_service_models.SettlementLog

	// THE ACCOUNT this row moved, and exactly one of them is set — the grain decides which
	// (#an-entry-names-an-order-or-a-shop). A caller that only ever posts against orders can keep
	// reading `State` and will never see a nil it did not ask for. (An order row moves its shop's balance too —
	// the-log-keeps-an-order-balance-and-a-shop-balance — read on the row's `ShopBalance`.)
	State     *settlement_service_models.OrderSettlement
	ShopState *settlement_service_models.ShopSettlement

	Created bool
}

// postOptions carries what only an in-process caller may ask for, so the wire request cannot.
type postOptions struct {
	// Take the cancel's amount from the account's LIVE sale rather than from the input. See CancelInput.
	changeFromLiveSale bool

	// The post is one of the ORDER'S OWN EVENTS from selling — the placement (openSale → PostEntry, source `order`) or
	// the cancel (CancelSale) — never the statement import nor a person's SettlementPost. Only such a post that OPENS
	// the account opens it under the order's latest fix's shop (openUnderLatestFix), and only such a post naming a shop
	// the order was in before a recorded fix lands under the account's shop instead of being refused (orderLeftShop).
	orderEvent bool
}

// setState attaches whichever account the write actually touched. Taken by value and stored as a
// pointer so the caller cannot mistake a zero struct for a real account.
func (r *PostResult) setState(
	hasOrder bool,
	order settlement_service_models.OrderSettlement,
	shop settlement_service_models.ShopSettlement,
) {
	if hasOrder {
		r.State = &order

		return
	}

	r.ShopState = &shop
}

// derefOrder reads a log row's grain as the wire does: an order id, or 0 for a shop-addressed row.
//
// ⚠ The 0 is a WIRE convention, never a storage one — the column is NULL, because 0 already means
// "not recorded" elsewhere in this ledger and one sentinel meaning two things is the bug this design
// keeps finding.
func derefOrder(id *uint64) uint64 {
	if id == nil {
		return 0
	}

	return *id
}

// lockShopAccount locks the shop's `shop_settlements` row FOR UPDATE, opening it first when the shop has none — the shop
// balance's serialisation point (the-log-keeps-an-order-balance-and-a-shop-balance): every row computes its
// `shop_balance` from the account's previous value, so two posts on one shop must queue here or one step is lost.
//
// LOCK FIRST, insert only on a miss: the common post meets an existing account and spends one statement. A miss then
// inserts-if-absent and locks — lock-then-read cannot protect a row that is not there yet, and DO NOTHING rather than
// an existence check, because the check and the insert would be the same race one level up.
//
// ⚠ ONE LOCK ORDER EVERYWHERE, so two writers never deadlock: a row naming an order takes its shop's account AFTER the
// order's `order_settlements` row; a shop move takes its shops' accounts in shop-id order, also after the order's.
func lockShopAccount(tx *gorm.DB, shopID, teamID uint64) (settlement_service_models.ShopSettlement, error) {
	var accounts []settlement_service_models.ShopSettlement

	err := tx.
		Clauses(clause.Locking{Strength: "UPDATE"}).
		Where("shop_id = ?", shopID).
		Limit(1).
		Find(&accounts).
		Error
	if err != nil {
		return settlement_service_models.ShopSettlement{}, err
	}

	if len(accounts) == 1 {
		return accounts[0], nil
	}

	opening := settlement_service_models.ShopSettlement{
		ShopID: shopID,
		TeamID: teamID,
	}

	err = tx.
		Clauses(clause.OnConflict{DoNothing: true}).
		Create(&opening).
		Error
	if err != nil {
		return settlement_service_models.ShopSettlement{}, err
	}

	var account settlement_service_models.ShopSettlement

	err = tx.
		Clauses(clause.Locking{Strength: "UPDATE"}).
		Where("shop_id = ?", shopID).
		Take(&account).
		Error

	return account, err
}

// shopBalanceAfter is a row's `shop_balance`: the shop's previous value plus the row's change — except the ESTIMATE
// (`initial_total` and its cancel, and the order's create deductions — isEstimateType), which carries the previous value
// unchanged (the-log-keeps-an-order-balance-and-a-shop-balance): no money moves when the marketplace names what it will
// keep, the payout that follows is already net of it. A sum of exact doubles, no rounding of its own.
func shopBalanceAfter(prev float64, settlementType string, change float64) float64 {
	if isEstimateType(settlementType) {
		return prev
	}

	return prev + change
}

// PostEntry is the in-process write path. See PostInput.
//
// Its production callers are the order's own placement event (openSale, topic `order-placed`) — its Estimasi under
// source `order` and its deductions under `order_create_deduction` — so a post from either source here IS an order
// event (postOptions.orderEvent): a placement delivered after a fix moved the account lands on it, and one that opens
// the account opens it under the latest fix's shop. Every other source keeps the plain rules; the wire
// (SettlementPost) never sets it, whatever source it names.
func (s *Service) PostEntry(ctx context.Context, in PostInput) (PostResult, error) {
	return s.postEntry(ctx, in, postOptions{
		orderEvent: in.SourceType == settlementv1.SourceType_SOURCE_TYPE_ORDER ||
			in.SourceType == settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION,
	})
}

// CancelSale posts an order's `initial_total_cancel`, taking the amount from the live sale. See
// CancelInput. Returns ErrNothingToCancel when the account holds no live sale.
func (s *Service) CancelSale(ctx context.Context, in CancelInput) (PostResult, error) {
	return s.postEntry(ctx, PostInput{
		TeamID:         in.TeamID,
		OrderID:        in.OrderID,
		ShopID:         in.ShopID,
		UniqueID:       in.UniqueID,
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL_CANCEL,
		// ⚠ The ONLY source a cancel is accepted from (#only-machines-post-the-cancel).
		SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER,
		OccurredOn: in.OccurredOn,
		ActorID:    in.ActorID,
		IsOverride: in.IsOverride,
		Note:       in.Note,
	}, postOptions{changeFromLiveSale: true, orderEvent: true})
}

func (s *Service) postEntry(ctx context.Context, in PostInput, opts postOptions) (PostResult, error) {
	var out PostResult

	typeText, ok := settlementTypeText[in.SettlementType]
	if !ok {
		return out, connect.NewError(connect.CodeInvalidArgument, errUnknownType)
	}

	sourceText, ok := sourceTypeText[in.SourceType]
	if !ok {
		return out, connect.NewError(connect.CodeInvalidArgument, errUnknownSource)
	}

	// ⚠ THE ONE RULE ENFORCED BY THE DATA RATHER THAN BY CONVENTION. A cancel zeroes the sale of an
	// order the order service still believes is live — so if a person could post one, the two systems
	// would disagree with no screen showing it. Having `order` as a source of its own is what makes
	// this a check instead of a comment.
	if typeText == typeInitialTotalCancel && sourceText != sourceOrder {
		return out, errCancelNotMachine
	}

	// The order's create deductions and their source go together, both ways
	// (the-create-deductions-are-sourced-order-create-deduction).
	if (typeText == typeDeduction) != (sourceText == sourceOrderCreateDeduction) {
		return out, errDeductionNotOrderCreate
	}

	// ⚠ THE GRAIN IS DECIDED BY THE TYPE, not left to the caller (#an-entry-names-an-order-or-a-shop).
	// Both directions are refused, because each would produce a row nothing can read correctly:
	//
	//   - a sale with no order has no account to open and never reaches the detail panel;
	//   - a system adjustment ON an order files a repair that spans many orders against one of them,
	//     and moves that order's balance for something the marketplace never did.
	if isInitialType(typeText) && in.OrderID == 0 {
		return out, errInitialNeedsOrder
	}

	if typeText == typeDeduction && in.OrderID == 0 {
		return out, errDeductionNeedsOrder
	}

	if typeText == typeSystemAdjustment && in.OrderID != 0 {
		return out, errAdjustmentIsShopWide
	}

	if typeText == typeWithdrawal && in.OrderID != 0 {
		return out, errWithdrawalIsShopWide
	}

	occurred, err := parseDate(in.OccurredOn)
	if err != nil {
		return out, err
	}

	// ⚠ POSTING IS THE FREEZE POINT, EXACT (the-backend-never-rounds-money): the change is stored as it is handed in,
	// never rounded — the row, its running balance, the state rows and every report folded from it are sums of exact
	// doubles, and each equals the log's running sum within the tolerance (san_money.Equal). The wire refuses NaN and
	// the infinities (double.finite); an in-process caller is held to the same.
	if math.IsNaN(in.Change) || math.IsInf(in.Change, 0) {
		return out, errChangeNotFinite
	}

	// A SHOP-ADDRESSED ROW ASKS THE SHOP FIRST, before the transaction (settlement-and-expense-ask-the-shop-first):
	// whether the shop is the team's — so no team opens, or writes on, another team's shop account — and, for an
	// imported row, who it counts for: the shop's primary CS (#settlement-asks-the-shop-for-its-primary-cs). An order
	// row asks nothing: its account and shop come from the order, which its own service checked.
	//
	// ⚠ A FAILED ASK IS HELD, NOT RETURNED — only a WRITE needs the answer. A retry of a row already
	// written is answered from the ledger inside the transaction, like every retry, and its user_id was
	// settled when it was first written. Returning the error here refused exactly that retry, and the
	// re-post that republishes a lost event, whenever the shop could not answer or had lost its primary.
	var (
		userID uint64
		askErr error
	)

	if in.OrderID == 0 {
		userID, askErr = s.askShop(ctx, in, sourceText)
	}

	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// THE ACCOUNT. Which table it lives in is the grain, but the protocol is identical either way:
		// insert-if-absent, then lock. The account must EXIST before it can be locked — lock-then-read
		// does not protect a row that is not there yet, and two concurrent first-postings would
		// otherwise both find nothing, both insert, and lose one update. DO NOTHING rather than an
		// existence check, because the check and the insert would be the same race one level up.
		var (
			orderState settlement_service_models.OrderSettlement
			shopState  settlement_service_models.ShopSettlement

			// A post naming another shop than the order account's — refused, but only AFTER the idempotency lookup
			// below: a retry of a row the ledger already holds under that shop (an order event redelivered after the
			// order's shop was fixed and the account moved, MoveOrderShop) is answered with its own row, as every
			// retry is, and writes nothing (an-orders-shop-is-fixed-and-counted-on-the-day).
			wrongShop bool

			// The shop a late order event NAMED, when it was re-addressed to the account's shop below; 0 otherwise.
			namedShop uint64
		)

		if in.OrderID != 0 {
			opening := settlement_service_models.OrderSettlement{
				OrderID: in.OrderID,
				TeamID:  in.TeamID,
				ShopID:  in.ShopID,
				// ⚠ STAMPED HERE AND NOWHERE ELSE. DO NOTHING leaves an existing account untouched, so
				// only the post that OPENS the account names the creator — set once, as decided.
				CreatedByUserID: in.CreatedByUserID,
			}

			inserted := tx.
				Clauses(clause.OnConflict{DoNothing: true}).
				Create(&opening)
			if inserted.Error != nil {
				return dbError(inserted.Error)
			}

			// Now guaranteed present, so this serialises every concurrent poster on one order.
			err := tx.
				Clauses(clause.Locking{Strength: "UPDATE"}).
				Where("order_id = ?", in.OrderID).
				Take(&orderState).
				Error
			if err != nil {
				return dbError(err)
			}

			// The scope proves the caller belongs to the team it named. It does NOT prove the account
			// does — so the account is checked too, or one team could append to another's ledger
			// simply by knowing an order id.
			if orderState.TeamID != in.TeamID {
				return errWrongTeam
			}

			// ⚠ THE ORDER EVENT THAT OPENS THE ACCOUNT OPENS IT WHERE THE LATEST FIX FILED THE ORDER (#222,
			// an-orders-shop-is-fixed-and-counted-on-the-day). A fix of the order's shop can reach settlement before the
			// account exists — the fix and the placement arrive on different topics, in any order — and moves nothing
			// then; opened under the shop the event names, the account would stay on the old shop for good. Only when
			// the insert above actually created the account, and only for the order's own events: an account the
			// statement import or a person's post opens is opened under the shop it names, as ever.
			if inserted.RowsAffected == 1 && opts.orderEvent {
				err = openUnderLatestFix(tx, &orderState)
				if err != nil {
					return dbError(err)
				}
			}

			wrongShop = orderState.ShopID != in.ShopID

			// ⚠ A LATE ORDER EVENT LANDS ON THE ACCOUNT'S SHOP (an-orders-shop-is-fixed-and-counted-on-the-day). An
			// event of the order emitted before a fix of its shop and delivered after settlement filed the account under
			// a later shop still names the old one; refused, it would be redelivered until it dead-lettered, the sale
			// left open. So when it names a shop the order was in before a recorded fix — selling's own move on any
			// claim, whatever order the fixes arrived in — it posts under the account's shop: the same figures per shop
			// and type, and the same balance, as when it landed first and the move then carried it. ONLY the order's own
			// events (opts.orderEvent): the statement import and a person's post still name the account's shop or are
			// refused (a-file-with-another-shops-orders-is-refused). Read on a mismatch only, under the account's lock
			// taken above — the lock every move takes. Its key is unchanged.
			if wrongShop && opts.orderEvent {
				left, err := orderLeftShop(tx, in.OrderID, in.ShopID)
				if err != nil {
					return dbError(err)
				}

				if left {
					namedShop = in.ShopID
					in.ShopID = orderState.ShopID
					wrongShop = false
				}
			}
		} else {
			// THE SHOP GRAIN. `shop_settlements` exists to be locked exactly as `order_settlements` is
			// — without a row to take FOR UPDATE, two concurrent shop-addressed posts read the same
			// previous balance and the second silently overwrites the first's position.
			var err error

			shopState, err = lockShopAccount(tx, in.ShopID, in.TeamID)
			if err != nil {
				return dbError(err)
			}

			// Same reasoning as the order account: the scope proves the caller's team, not the
			// account's. A shop belongs to one team, so a mismatch means the caller named someone
			// else's shop — and when the shop itself said so, it reads as the shop does: NotFound, never confirming
			// the id (settlement-and-expense-ask-the-shop-first). An account another team opened before the shop
			// was asked is not re-homed: the shop's own team still meets errWrongTeam on it.
			if shopState.TeamID != in.TeamID {
				if isShopNotTheTeams(askErr) {
					return askErr
				}

				return errWrongTeam
			}
		}

		// IDEMPOTENCY. `.Find` rather than `.First` — a miss here is the NORMAL case, and First would
		// turn it into an error to unwrap.
		//
		// ⚠ Keyed on `unique_id` ALONE (#00002). The index it mirrors is global rather than scoped to
		// the order, because `order_id` is nullable — a shop-addressed row has no order to scope by,
		// and Postgres would have let `(NULL, key)` insert twice.
		//
		// ⚠ BEFORE THE LIVE-SALE RULES BELOW, deliberately: a retried cancel finds its own row here and
		// returns it, where the rules would otherwise see the zeroed sale and refuse the retry.
		var existing settlement_service_models.SettlementLog

		err = tx.
			Where("unique_id = ?", in.UniqueID).
			Limit(1).
			Find(&existing).
			Error
		if err != nil {
			return dbError(err)
		}

		// A hit on ANOTHER account is a collision, not a retry. Returning it would hand the caller a
		// row from an account it never wrote to, labelled as its own successful (idempotent) write.
		// Compared across the GRAIN too: an order row and a shop row are different accounts even when
		// they share a shop.
		//
		// ⚠ AND ACROSS SHOPS (#a-key-held-by-another-account-is-refused). Two shop rows both read as
		// order 0, so comparing the order alone let a shop row's key held by ANOTHER shop — or another
		// team's shop — come back as this caller's own "already written", with nothing written for it.
		// A shop belongs to one team, so comparing the shop covers the team.
		//
		// A late order event re-addressed above may find its own row under the shop it NAMED — posted before the
		// move, which then carried it to this shop: that is its retry, answered as it was before the move.
		heldUnderNamedShop := namedShop != 0 &&
			derefOrder(existing.OrderID) == in.OrderID &&
			existing.ShopID == namedShop

		if existing.ID != 0 && !heldUnderNamedShop &&
			(derefOrder(existing.OrderID) != in.OrderID || existing.ShopID != in.ShopID) {
			return errUniqueIDTaken
		}

		if existing.ID != 0 {
			// Already written. Return it unchanged, and say so — a caller whose key recipe is broken
			// has no other way to learn that it has silently stopped recording.
			out = PostResult{Entry: existing, Created: false}
			out.setState(in.OrderID != 0, orderState, shopState)

			return nil
		}

		if wrongShop {
			return errWrongShop
		}

		// A NEW shop row the shop did not vouch for — another team's or an unknown shop, no answer, or an imported
		// row with no person to count for — refused now, with the ask's own reason. The account the insert above
		// may have opened for it rolls back with the transaction, so nothing is written.
		if askErr != nil {
			return askErr
		}

		// A reversal points BACKWARDS at a row of the SAME account. Checked because a dangling pointer
		// in an append-only ledger can never be repaired by an edit.
		//
		// ⚠ `order_id = ?` cannot express the shop grain — in SQL, `order_id = NULL` is never true. The
		// predicate is split so a shop-addressed reversal is scoped to its shop instead.
		if in.ReversesID != 0 {
			var reversed settlement_service_models.SettlementLog

			scoped := tx.Where("id = ?", in.ReversesID)
			if in.OrderID != 0 {
				scoped = scoped.Where("order_id = ?", in.OrderID)
			} else {
				scoped = scoped.Where("order_id IS NULL AND shop_id = ?", in.ShopID)
			}

			err = scoped.Limit(1).Find(&reversed).Error
			if err != nil {
				return dbError(err)
			}

			if reversed.ID == 0 {
				return errReversesUnknown
			}

			// THE NEGATION, SAME TYPE (a-correction-is-a-new-row): a reversal undoes exactly the row it names.
			if reversed.SettlementType != typeText || !san_money.Equal(in.Change, -reversed.Change) {
				return errReversalNotOpposite
			}

			// ⚠ A ROW IS REVERSED ONCE (a-shop-entry-reverses-inline). Read under the ACCOUNT's lock — the row and its
			// reversal are on one account (the scoped lookup above proves it) — so two reversals of one row under
			// different keys serialise here and the second finds the first. A retry under the SAME key never gets
			// this far: the idempotency lookup above answered it with its own row.
			var reversal settlement_service_models.SettlementLog

			err = tx.
				Select("id").
				Where("reverses_id = ?", in.ReversesID).
				Limit(1).
				Find(&reversal).
				Error
			if err != nil {
				return dbError(err)
			}

			if reversal.ID != 0 {
				return errAlreadyReversed
			}
		}

		// THE LIVE SALE'S RULES — read under the account's lock, so two concurrent posts cannot both see
		// "no live sale" and both open one.
		if in.OrderID != 0 {
			if opts.changeFromLiveSale {
				if san_money.IsZero(orderState.InitialTotal) {
					return ErrNothingToCancel
				}

				// The exact opposite of the live sale: `initial_total` is NEGATIVE on the log and the
				// state stores it POSITIVE, so the cancel's positive change is the state's own figure.
				in.Change = orderState.InitialTotal
			}

			// A reversal (reverses_id set) is how a live sale is taken DOWN, so it is exempt — it is the
			// first half of reverse-then-repost.
			if typeText == typeInitialTotal && in.ReversesID == 0 && !san_money.IsZero(orderState.InitialTotal) {
				return errSaleAlreadyOpen
			}

			// Compared past san_money's tolerance, never a bare > on two doubles.
			if typeText == typeInitialTotalCancel && in.Change > orderState.InitialTotal && !san_money.Equal(in.Change, orderState.InitialTotal) {
				return errCancelExceedsSale
			}
		}

		// THE SHOP'S ACCOUNT, for a row naming an order — the shop balance moves on every row
		// (the-log-keeps-an-order-balance-and-a-shop-balance). Taken AFTER the order's row (one lock order everywhere),
		// once every refusal above has passed, and held only for the write below: the shop's row is the hot one, every
		// order of the shop and its statement import queue on it. The shop is the account's — a late event was
		// re-addressed to it above, and any other shop was refused. A shop row locked its account above.
		if in.OrderID != 0 {
			shopState, err = lockShopAccount(tx, in.ShopID, in.TeamID)
			if err != nil {
				return dbError(err)
			}
		}

		entry := settlement_service_models.SettlementLog{
			ShopID:         in.ShopID,
			TeamID:         in.TeamID,
			ActorID:        in.ActorID,
			IsOverride:     in.IsOverride,
			UserID:         userID,
			SourceType:     sourceText,
			SettlementType: typeText,
			Change:         in.Change,
			// Sums of exact doubles — no rounding of their own; each equals its Σ of the log within the tolerance.
			ShopBalance: shopBalanceAfter(shopState.LastBalance, typeText, in.Change),
			UniqueID:    in.UniqueID,
			OccurredOn:  occurred,
			// `posted_on` is left to the column's DEFAULT CURRENT_DATE and read back by the insert, so
			// the day the event announces is the day the database stored — one calendar, the session's.
			Note: in.Note,
		}

		// The ORDER's running position — a shop row has none (NULL).
		if in.OrderID != 0 {
			order := in.OrderID
			entry.OrderID = &order

			orderBalance := orderState.LastBalance + in.Change
			entry.OrderBalance = &orderBalance
		}

		if in.ReversesID != 0 {
			reverses := in.ReversesID
			entry.ReversesID = &reverses
		}

		err = tx.Create(&entry).Error
		if isUniqueViolation(err) {
			// A KEY ANOTHER ACCOUNT IS WRITING AT THIS VERY MOMENT (a-colliding-key-at-once-is-refused-the-same).
			// Under the account lock a same-account retry was always found by the lookup above, so a duplicate
			// here can only be ANOTHER account's key, still uncommitted when we looked — refused exactly as the
			// lookup refuses one committed a moment earlier, never a server fault.
			return errUniqueIDTaken
		}

		if err != nil {
			return dbError(err)
		}

		// THE PROJECTIONS — the order's account for an order row, and the shop's account for every row that moves the
		// shop balance. Each is the same formula over the rows of its account:
		//
		//	order  last_balance    =  SUM(change) over the order's rows
		//	order  initial_total   = −SUM(change) over the two initial types
		//	order  deduction_total = −SUM(change) over its `deduction` rows (00016)
		//	shop   last_balance    =  SUM(change) over the shop's rows but the two initial types (the estimate)
		//
		// The second line is why a cancel needs no special case. Its `change` is the exact opposite of
		// the sale's, so the running sum returns to zero on its own — and the third returns to zero the same way, from the
		// cancel's opposite of each deduction.
		if in.OrderID != 0 {
			orderState.LastBalance = *entry.OrderBalance

			if isInitialType(typeText) {
				orderState.InitialTotal -= in.Change
			}

			// ⚠ WHAT REACHED US is `last_balance + initial_total + deduction_total`: a deduction moves the balance and
			// never the sale, so without this sum every deduction would read as money received (Dana cair 88.000 read
			// as 100.000 — an-order-carries-its-marketplace-deductions).
			if typeText == typeDeduction {
				orderState.DeductionTotal -= in.Change
			}

			err = tx.
				Model(&settlement_service_models.OrderSettlement{}).
				Where("order_id = ?", in.OrderID).
				Updates(map[string]any{
					"initial_total":   orderState.InitialTotal,
					"deduction_total": orderState.DeductionTotal,
					"last_balance":    orderState.LastBalance,
					"updated_at":      gorm.Expr("NOW()"),
				}).
				Error
			if err != nil {
				return dbError(err)
			}
		}

		// ⚠ The ESTIMATE leaves the shop's account as it was — its row carried the value unchanged, so there is nothing
		// to write. (A shop row is never an estimate: the type guards above refuse an initial row or a deduction with no
		// order.)
		if !isEstimateType(typeText) {
			shopState.LastBalance = entry.ShopBalance

			err = tx.
				Model(&settlement_service_models.ShopSettlement{}).
				Where("shop_id = ?", in.ShopID).
				Updates(map[string]any{
					"last_balance": shopState.LastBalance,
					"updated_at":   gorm.Expr("NOW()"),
				}).
				Error
			if err != nil {
				return dbError(err)
			}
		}

		out = PostResult{Entry: entry, Created: true}
		out.setState(in.OrderID != 0, orderState, shopState)

		return nil
	})
	if err != nil {
		return PostResult{}, err
	}

	// ANNOUNCED AFTER THE COMMIT, and never fatal — the row is the truth and the event is how its
	// readers learn of it. Published on an idempotent hit too: that is how a publish that failed the
	// first time is repaired by simply retrying the post, and every consumer dedups on the derived id.
	s.publishPosted(ctx, out)

	// The order learns its account opened — after the commit and never fatal, like the publish (markOpened).
	s.markOpened(ctx, out)

	return out, nil
}
