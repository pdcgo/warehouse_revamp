package liability_v1

import (
	"context"
	"errors"

	"gorm.io/gorm/clause"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
)

// OrderLine is one line of a placed order, in this service's own terms: who owns the goods and what
// the line came to. Not the wire type — the push handler translates, so the ledger's domain does not
// depend on another service's contract.
type OrderLine struct {
	OwningTeamID uint64
	Quantity     uint32
	// The line's FROZEN TOTAL, rupiah — what inventory's take priced it at, the goods plus the product's own markup
	// on another team's product (inventory-computes-the-markup). Posted as it came; 0 = not known.
	Total float64
}

// PlacedOrder is what liability needs to charge an order (#186).
type PlacedOrder struct {
	// The SELLING team — the one that owes, on every fee an order produces.
	TeamID uint64
	// The warehouse that fulfils it: the creditor of the order fee.
	WarehouseID uint64
	OrderID     uint64
	Lines       []OrderLine

	// THE WAREHOUSE'S FEE, as the order froze it (the-event-carries-the-warehouse-fee), rupiah. nil = an order placed
	// before fees were frozen, charged nothing rather than guessed at.
	WarehouseFee *float64

	// WHO PLACED THE ORDER (every-entry-names-who-posted-it). It arrives on `OrderPlacedEvent`
	// because this runs from a Pub/Sub push and there is no request context to read it from — and a
	// redelivery hours later must still name the person who placed the order, not whoever happens to
	// be around when it is retried.
	ActorID uint64

	// Whether that person placed it as Root or the Administrator from outside the selling team
	// (an-override-is-stamped-in-every-service). Carried by the event for the same reason as ActorID — there is no
	// caller here to ask — and stamped on both legs of every fee the order posts.
	ActorIsOverride bool
}

// ChargeOrder posts an order's fees (#186): the WAREHOUSE FEE to the fulfilling warehouse, and a PRODUCT
// FEE to each team whose goods the order sold.
//
// ⚠ EVERY POSTING IS IDEMPOTENT, and it has to be: this runs from a Pub/Sub push, which delivers at
// least once. `ErrAlreadyPosted` is swallowed per fee rather than failing the batch — a redelivery
// where one fee landed and another did not must be able to complete the second without refusing the
// first.
//
// Each fee is its OWN transaction rather than one covering all of them. That looks weaker and is
// deliberately not: the alternative is that a single bad counterparty rolls back fees that were
// perfectly correct, and the redelivery then has to re-post them all — which is only safe because of
// the idempotency this design already has. Per-fee, a partial success stays done and the redelivery
// finishes the rest.
//
// ⚠ A CANCEL MAY HAVE COME FIRST (ordering-is-each-services-job, #549). The placement and the cancel ride two topics with
// no ordering key, so the cancel can land before this placement, or between two of its fees, and find nothing (or not
// everything) to reverse. It is KEPT before it reads (ReverseOrder), and this reads it after every fee is posted: either
// the cancel saw a fee and reversed it, or it was kept before the fee committed and the read below reverses it. A
// cancelled order is never left charged, whichever event arrives first.
func (s *Service) ChargeOrder(ctx context.Context, order PlacedOrder) error {
	err := s.chargeWarehouseFee(ctx, order)
	if err != nil {
		return err
	}

	err = s.chargeProductFees(ctx, order)
	if err != nil {
		return err
	}

	return s.reverseIfCancelled(ctx, order.TeamID, order.OrderID)
}

// chargeWarehouseFee bills the fulfilling warehouse the fee the ORDER froze (the-event-carries-the-warehouse-fee).
//
// IT READS NO RATE. The fee was priced once, by warehouse_service, when the order was placed, and the order kept it;
// this posts that number. The flat `handling_fee` of liability_terms is not read any more — step 4 of
// the-flat-rate-is-dropped-last, the switch-over day — so a rate edited between the sale and this delivery cannot
// charge a number the order never saw.
//
// ⚠ POSTED EXACT. The fee arrives as a double (rupiah-is-floating-point), often a fraction of a percentage, and the
// ledger stores it as it is — never rounded (the-backend-never-rounds-money).
//
// No fee (an order placed before fees were frozen) and a fee of 0 both post nothing: a zero entry would consume this
// pair's idempotency key for the order.
func (s *Service) chargeWarehouseFee(ctx context.Context, order PlacedOrder) error {
	if order.WarehouseID == 0 || order.WarehouseID == order.TeamID {
		// An order with no warehouse cannot say who fulfilled it, and a team fulfilling its own order
		// owes nobody. Neither is an error worth failing a delivery over.
		return nil
	}

	if order.WarehouseFee == nil {
		return nil
	}

	// Posted exactly as the order froze it — a double, often a fraction of a percentage fee (the-backend-never-rounds-
	// money). A fee of nothing (0, or float dust) is no movement, so it is skipped here rather than refused.
	fee := *order.WarehouseFee
	if !san_money.Positive(fee) {
		return nil
	}

	return s.postOrderFee(ctx, order.TeamID, order.WarehouseID, fee,
		SourceTypeOrderFee, order.ActorID, order.ActorIsOverride, order.OrderID)
}

// chargeProductFees bills each OWNING TEAM for its goods that this order sold.
//
// THE FEE IS THE FROZEN LINE TOTALS, POSTED AS THEY CAME (the-ledger-charges-the-frozen-line-total):
//
//	fee = Σ over that team's lines of the line's total
//
// and this service READS NO MARKUP. The markup is the product's own (`products.cross_markup_bps`), applied once by
// inventory's take and frozen on the order line — so the figure the order form previewed, the figure the order froze
// and the figure posted here are one number. A rate of this service's own would be a second answer that could
// disagree, and a rate read at posting time would let a markup changed after the sale rewrite what the sale owed.
//
// The total is still COST-anchored, never the buyer-paid price (the-product-fee-is-the-line-total): goods that cost
// 60.000 at a 20% markup owe the owner 72.000 whatever the buyer paid for them.
//
// ONE FEE PER OWNING TEAM, not per line: two lines of the same team's goods are one debt, and the
// idempotency key is (source_type, source_id, counterparty), so per-line postings would collide.
//
// ⚠ POSTED EXACT, on the SUM. The totals arrive as doubles (rupiah-is-floating-point) and the sum of the lines is
// posted as it is, never rounded (the-backend-never-rounds-money) — one entry per owner, the exact Σ of its lines.
func (s *Service) chargeProductFees(ctx context.Context, order PlacedOrder) error {
	totalByOwner := map[uint64]float64{}

	for _, line := range order.Lines {
		owner := line.OwningTeamID

		// 0 = the owner could not be resolved when the order was placed. Nobody to pay, and a guess
		// would be a debt against a team picked by accident.
		if owner == 0 || owner == order.TeamID {
			continue
		}

		totalByOwner[owner] += line.Total
	}

	// Sorted so a redelivery posts in the same order as the first attempt. It changes no outcome —
	// each fee is its own transaction and its own idempotency key — but it makes the ledger's ids
	// read in a stable order, which matters when somebody is comparing two runs by eye.
	owners := make([]uint64, 0, len(totalByOwner))
	for owner := range totalByOwner {
		owners = append(owners, owner)
	}

	sortUint64s(owners)

	for _, owner := range owners {
		fee := totalByOwner[owner]

		// ⚠ A TOTAL OF ZERO MEANS UNKNOWN, NOT FREE — goods whose take valued nothing (received with no
		// recorded cost), or an order placed before its lines froze a total. Either way the owning team is
		// silently owed nothing for goods that really left its stock.
		//
		// The decision (Q10) is to LET THAT STAND and have the reconciliation report name it, rather
		// than refuse a real sale over a bookkeeping gap. Nothing is posted, because a zero-amount
		// entry would consume this pair's idempotency key for this order — so the real fee, if the
		// total were ever backfilled, could never be posted afterwards.
		if !san_money.Positive(fee) {
			continue
		}

		err := s.postOrderFee(ctx, order.TeamID, owner, fee, SourceTypeProductFee, order.ActorID,
			order.ActorIsOverride, order.OrderID)
		if err != nil {
			return err
		}
	}

	return nil
}

// postOrderFee posts one fee, treating "already posted" as done.
func (s *Service) postOrderFee(
	ctx context.Context,
	debtorID, creditorID uint64,
	amount float64,
	sourceType SourceType,
	actorID uint64,
	actorIsOverride bool,
	orderID uint64,
) error {
	_, err := s.PostEntry(ctx, nil, Posting{
		DebtorTeamID:   debtorID,
		CreditorTeamID: creditorID,
		Amount:         amount,
		SourceType:     sourceType,
		SourceID:       orderID,
		ActorID:        actorID,
		IsOverride:     actorIsOverride,
	})
	if errors.Is(err, ErrAlreadyPosted) {
		return nil
	}

	return err
}

// ReverseOrder undoes an order's fees when it is cancelled (#186).
//
// ⚠ IT READS BACK WHAT WAS CHARGED rather than being told. The cancel event carries only ids, and it
// does not need more: the ledger already knows exactly which counterparties were billed and how much,
// so re-deriving it from the order would be a second calculation that could disagree with the first.
// A rate changed between placement and cancellation would make it disagree by design.
//
// A REVERSAL IS A COMPENSATING ENTRY, never a delete. The original stays, the balance nets to zero,
// and the history shows the fee was charged and then returned — "the fee briefly existed" is exactly
// what an audit needs to see.
// ⚠ `actorID` IS WHOEVER CANCELLED, not whoever placed. The reversal is a second act and often a
// second person, and the ledger records who caused each movement rather than who caused the
// original (every-entry-names-who-posted-it). `actorIsOverride` is that same canceller's flag, for the same reason: the
// reversal is stamped by the act that caused it, never by the placement it undoes (an-override-is-stamped-in-every-service).
//
// ⚠ THE CANCEL IS KEPT FIRST (ordering-is-each-services-job, #549) — one row per order in `liability_order_cancels`,
// committed on its own BEFORE the charged fees are read. A cancel that arrives before its placement finds nothing to
// reverse; the late placement then reads it after charging (ChargeOrder → reverseIfCancelled) and reverses its own
// fees, named by this canceller. Kept after the read instead, a placement charging between the two would find no
// cancel and the order would stay charged for good.
func (s *Service) ReverseOrder(ctx context.Context, teamID, orderID, actorID uint64, actorIsOverride bool) error {
	kept := liability_service_models.LiabilityOrderCancel{
		OrderID:    orderID,
		TeamID:     teamID,
		ActorID:    actorID,
		IsOverride: actorIsOverride,
	}

	// The first cancel kept; a redelivery inserts nothing.
	err := s.db.
		WithContext(ctx).
		Clauses(clause.OnConflict{DoNothing: true}).
		Create(&kept).
		Error
	if err != nil {
		return err
	}

	return s.reverseCharged(ctx, teamID, orderID, actorID, actorIsOverride)
}

// reverseIfCancelled reverses an order's fees when its cancel is already kept — a cancel delivered before the placement
// that just charged them, or between two of its fees (#549). One read of the kept cancel by its key; none (the common
// placement) reverses nothing. Every reversal names the CANCEL's actor and flag, as ReverseOrder's do.
//
// ⚠ ONLY A CANCEL OF THE PLACEMENT'S OWN SELLING TEAM — the debtor the fees were charged to.
func (s *Service) reverseIfCancelled(ctx context.Context, teamID, orderID uint64) error {
	var kept []liability_service_models.LiabilityOrderCancel

	err := s.db.
		WithContext(ctx).
		Where("order_id = ? AND team_id = ?", orderID, teamID).
		Limit(1).
		Find(&kept).
		Error
	if err != nil {
		return err
	}

	if len(kept) == 0 {
		return nil
	}

	return s.reverseCharged(ctx, teamID, orderID, kept[0].ActorID, kept[0].IsOverride)
}

// reverseCharged posts the opposite of every order fee the selling team was charged and not yet refunded — the same
// work whoever runs it, the cancel or a placement that arrived after it: a reversal is keyed like the fee it undoes, so
// the second to run meets ErrAlreadyPosted and writes nothing.
func (s *Service) reverseCharged(ctx context.Context, teamID, orderID, actorID uint64, actorIsOverride bool) error {
	var charged []liability_service_models.LiabilityLog

	// The DEBTOR'S legs only. Both sides of a movement are stored, so reading every row for this
	// order would find each fee twice and reverse it twice — the second one refused as a duplicate,
	// but only by luck rather than by intent.
	err := s.db.
		WithContext(ctx).
		Where("team_id = ? AND source_id = ? AND reversal = ?", teamID, orderID, false).
		Where("source_type IN ?", []string{sourceOrderFee, sourceProductFee}).
		Order("id").
		Find(&charged).
		Error
	if err != nil {
		return err
	}

	for i := range charged {
		entry := charged[i]

		// The debtor's leg is negative; the amount to reverse is its magnitude.
		amount := -entry.Amount
		if amount <= 0 {
			continue
		}

		_, err = s.PostEntry(ctx, nil, Posting{
			DebtorTeamID:   entry.TeamID,
			CreditorTeamID: entry.CounterpartyID,
			Amount:         amount,
			SourceType:     sourceTypeFromText(entry.SourceType),
			SourceID:       entry.SourceID,
			Reversal:       true,
			ActorID:        actorID,
			IsOverride:     actorIsOverride,
		})
		if err != nil && !errors.Is(err, ErrAlreadyPosted) {
			return err
		}
	}

	return nil
}

// sortUint64s is an insertion sort over a handful of team ids — small enough that pulling in `sort`
// would be the heavier choice, the same call `encodeTouched` makes in selling_service.
func sortUint64s(ids []uint64) {
	for i := 1; i < len(ids); i++ {
		for j := i; j > 0 && ids[j] < ids[j-1]; j-- {
			ids[j], ids[j-1] = ids[j-1], ids[j]
		}
	}
}
