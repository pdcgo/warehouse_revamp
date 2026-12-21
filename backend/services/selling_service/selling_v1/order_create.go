package selling_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// The draft was turned into an order between the page loading it and this one committing — two people pressed Promote
// at once. The second order rolls back, so a draft becomes exactly one order.
var errDraftAlreadyPlaced = errors.New("this draft has already been turned into an order")

// OrderCreate records a new order (status PLACED) and its lines in one transaction. The shop must
// belong to the scoped team.
//
// THE ONE DOOR INTO `orders` (a-draft-becomes-an-order-through-order-create). The create form calls it, and so does the
// draft page's Promote, with `order_draft_id`: the order is whatever the request says, and the draft is deleted in the
// order's own transaction — the order keeping, from the deleted row, the one thing no form carries: the marketplace's
// income breakdown (an-order-carries-its-marketplace-deductions). The work itself is placeOrder (order_place.go).
func (s *Service) OrderCreate(
	ctx context.Context,
	req *connect.Request[sellingv1.OrderCreateRequest],
) (*connect.Response[sellingv1.OrderCreateResponse], error) {
	teamID := req.Msg.GetTeamId()
	key := req.Msg.GetIdempotencyKey()

	// THE KEY FIRST (the-order-refuses-a-used-key; ⚠ the order of the checks awaits the owner, #10 Q10 — built as
	// recommended): its shape, then whether an order already holds it — before the draft, the owner lookup, the credit
	// check and the take, so a used key costs one indexed read and moves nothing. The unique index is the backstop for
	// two submits of one key in the same second (placeOrder).
	err := keyShapeError(key)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}

	err = s.refuseUsedKey(ctx, key)
	if err != nil {
		return nil, err
	}

	finishesDraft, err := s.draftToFinish(ctx, teamID, req.Msg.GetOrderDraftId())
	if err != nil {
		return nil, err
	}

	order, err := s.placeOrder(ctx, &orderPlacement{
		teamID:        teamID,
		shopID:        req.Msg.GetShopId(),
		warehouseID:   req.Msg.GetWarehouseId(),
		customerName:  req.Msg.GetCustomerName(),
		customerPhone: req.Msg.GetCustomerPhone(),
		// Optional — placeOrder trims it and never refuses an empty one (the-buyers-username-is-optional).
		buyerUsername: req.Msg.GetBuyerUsername(),
		address:       req.Msg.GetAddress(),
		// The courier (no-order-without-a-courier — placeOrder refuses 0).
		shipmentChannelID: req.Msg.GetShipmentChannelId(),
		note:              req.Msg.GetNote(),
		receipt:           req.Msg.GetReceipt(),
		receiptCode:       req.Msg.GetReceiptCode(),
		// The platform's two dates (platform-created-at-is-required-at-finalize — placeOrder refuses a missing one).
		platformCreatedAt:        req.Msg.GetPlatformCreatedAtUnix(),
		platformShipmentDeadline: req.Msg.GetPlatformShipmentDeadlineUnix(),
		// What the buyer paid (platform-total-is-required-at-finalize — placeOrder refuses a 0). The order's own money
		// is not in the request: placeOrder freezes it from the take.
		platformTotal: req.Msg.GetPlatformTotal(),
		// The storefront's own id for this order — required by the request's validation
		// (an-order-ref-is-required-by-the-rpc). From the draft page it is the draft's external id, seeded on screen.
		orderExternalRefID: req.Msg.GetOrderExternalRefId(),
		items:              req.Msg.GetItems(),
		// The submit's own key, stored on the order (the-order-stores-its-idempotency-key).
		idempotencyKey: key,
		inTx:           finishesDraft,
	})
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&sellingv1.OrderCreateResponse{Order: orderToProto(order, teamID)}), nil
}

// draftToFinish checks the draft an order finishes and returns its deletion, to run inside the order's transaction —
// nil when the order finishes none.
//
// The draft must be the scoped team's AND the caller's, the lookup every draft RPC makes: a draft is its author's
// inbox, and a colleague's is NotFound, never Forbidden, so its existence is not disclosed.
func (s *Service) draftToFinish(
	ctx context.Context,
	teamID, draftID uint64,
) (func(tx *gorm.DB, _ *selling_service_models.Order) error, error) {
	if draftID == 0 {
		return nil, nil
	}

	authorID, err := draftAuthor(ctx)
	if err != nil {
		return nil, err
	}

	var found int64

	err = s.db.
		WithContext(ctx).
		Model(&selling_service_models.OrderDraft{}).
		Where("id = ? AND team_id = ? AND author_user_id = ?", draftID, teamID, authorID).
		Count(&found).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	if found == 0 {
		return nil, connect.NewError(connect.CodeNotFound, errDraftMissing)
	}

	// INSIDE the order's transaction: a refused order (no stock, no fee rate) rolls this back too, and the draft is
	// still there to fix and try again. ⚠ A delete that finds nothing means another Promote committed first — its
	// row lock made this one wait, then the row was gone — so this order rolls back rather than become the second.
	return func(tx *gorm.DB, order *selling_service_models.Order) error {
		// The delete RETURNS the draft's income breakdown (an-order-carries-its-marketplace-deductions) — the one thing
		// the order takes from its draft rather than from the request: the marketplace's read, on no form. Read AS THE
		// ROW STANDS WHEN IT IS DELETED, so a re-push landing between the page's read and this commit is the one kept,
		// and a push holding the row makes this wait for it and then read its whole set.
		var gone []selling_service_models.OrderDraft

		res := tx.
			Clauses(clause.Returning{Columns: []clause.Column{
				{Name: "income_sub_total"},
				{Name: "income_total"},
				{Name: "income_deductions"},
			}}).
			Where("id = ?", draftID).
			Delete(&gone)
		if res.Error != nil {
			return dbError(res.Error)
		}

		if res.RowsAffected == 0 || len(gone) == 0 {
			return connect.NewError(connect.CodeAborted, errDraftAlreadyPlaced)
		}

		return keepDraftIncome(tx, order, &gone[0])
	}, nil
}

// keepDraftIncome writes the finished draft's income breakdown onto its order — the row, in the order's transaction,
// and the order in memory, which the create's answer and its Order Placed are built from. A draft with none leaves the
// order with none (the three columns stay NULL).
func keepDraftIncome(tx *gorm.DB, order *selling_service_models.Order, draft *selling_service_models.OrderDraft) error {
	if draft.IncomeSubTotal == nil {
		return nil
	}

	order.IncomeSubTotal = draft.IncomeSubTotal
	order.IncomeTotal = draft.IncomeTotal
	order.IncomeDeductions = draft.IncomeDeductions

	err := tx.
		Model(&selling_service_models.Order{}).
		Where("id = ?", order.ID).
		UpdateColumns(map[string]any{
			"income_sub_total":  order.IncomeSubTotal,
			"income_total":      order.IncomeTotal,
			"income_deductions": order.IncomeDeductions,
		}).
		Error
	if err != nil {
		return dbError(err)
	}

	return nil
}
