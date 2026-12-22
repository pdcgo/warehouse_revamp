package selling_v1

import (
	"context"
	"errors"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_marketplace"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// A draft must know whose it is. Unlike an expense's `created_by`, this is not decoration: the list
// narrows to the author, so a draft written with author 0 would appear in nobody's list — pushed
// successfully and then invisible. Refusing is the honest answer.
var errDraftNoAuthor = errors.New("a draft must have an author — no identity on the request")

// OrderDraftPush is the third-party app's intake (#191). CREATE-OR-UPDATE on
// (team_id, source, external_id), writing UNTOUCHED FIELDS ONLY.
//
// The two halves, and why they are one RPC:
//
//   - Idempotent on the external ref. An external caller on a flaky network WILL retry, and without
//     the dedupe key one bad connection quietly fills somebody's list with near-identical drafts.
//   - Yields to a human. Fields a person has edited through OrderDraftUpdate are left exactly as they
//     are, so a background re-scrape can never destroy ten minutes of mapping work.
//
// The app and the person authenticate as the same user, so identity cannot tell them apart — the RPC
// name is the whole distinction. This one yields; OrderDraftUpdate wins.
//
// ⚠ It publishes NOTHING. Placement fires OrderCreatedEvent (#153) and revenue consumes it (#75); a
// draft that published would put an unfinished scrape into the month's margin.
func (s *Service) OrderDraftPush(
	ctx context.Context,
	req *connect.Request[sellingv1.OrderDraftPushRequest],
) (*connect.Response[sellingv1.OrderDraftPushResponse], error) {
	authorID, err := draftAuthor(ctx)
	if err != nil {
		return nil, err
	}

	// THE MARKETPLACE'S INCOME BREAKDOWN, when sent, must add up (an-order-carries-its-marketplace-deductions):
	// sub_total + Σ amount = total, else the WHOLE push is refused and nothing is written — as a non-finite
	// platform_total is. The app runs the same check first and pushes without it when it fails, so no draft is lost.
	err = incomeBreakdownError(req.Msg.GetIncomeBreakdown())
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}

	// A draft pushed onto a shop is a write on it (a-write-needs-a-grant-or-a-manager): the app's login needs a grant
	// or a manager role, and a closed shop takes no new drafts (a-closed-shop-refuses-only-new-selling). A draft with
	// no shop yet (0) writes on none — it is checked when a shop is set, and again at Promote.
	if shopID := req.Msg.GetShopId(); shopID != 0 {
		err = s.refuseShopWrite(ctx, req.Msg.GetTeamId(), shopID)
		if err != nil {
			return nil, err
		}
	}

	draft, created, err := s.pushDraft(ctx, req.Msg, authorID)
	if err != nil {
		// Two pushes of the same external ref arriving together: both find nothing and both insert,
		// and one loses on the unique index. Losing that race means the draft EXISTS now, which is
		// precisely what the caller asked for — so run again and take the update path rather than
		// handing a retryable RPC an error it would only retry into the same answer.
		if errors.Is(err, gorm.ErrDuplicatedKey) {
			draft, created, err = s.pushDraft(ctx, req.Msg, authorID)
		}

		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
	}

	return connect.NewResponse(&sellingv1.OrderDraftPushResponse{
		Draft:   draftToProto(draft),
		Created: created,
	}), nil
}

// pushDraft is the create-or-update itself, in one transaction. Split out so the duplicate-key race
// above can simply run it again.
func (s *Service) pushDraft(
	ctx context.Context,
	msg *sellingv1.OrderDraftPushRequest,
	authorID uint64,
) (*selling_service_models.OrderDraft, bool, error) {
	var (
		draft   selling_service_models.OrderDraft
		created bool
	)

	// Whether the author pushes from outside the team (an-override-is-stamped-in-every-service) — stamped beside the
	// author on both paths, and following the push exactly as the author does.
	override := eventOverride(ctx)

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// FOR UPDATE, because the merge is read-then-write: two pushes of the same draft would
		// otherwise both read the touched set, both decide a field is free, and the later one would
		// win over an edit that landed between them.
		findErr := tx.
			Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("team_id = ? AND source = ? AND external_id = ?",
				msg.GetTeamId(), msg.GetSource(), msg.GetExternalId()).
			Take(&draft).
			Error

		if errors.Is(findErr, gorm.ErrRecordNotFound) {
			created = true

			return createDraft(tx, msg, authorID, override, &draft)
		}

		if findErr != nil {
			return findErr
		}

		return mergeDraft(tx, msg, authorID, override, &draft)
	})
	if err != nil {
		return nil, false, err
	}

	return &draft, created, nil
}

// createDraft writes a draft that did not exist. Nothing is touched yet, so every field the app sent
// is taken as-is.
func createDraft(
	tx *gorm.DB,
	msg *sellingv1.OrderDraftPushRequest,
	authorID uint64,
	override bool,
	draft *selling_service_models.OrderDraft,
) error {
	*draft = selling_service_models.OrderDraft{
		TeamID:        msg.GetTeamId(),
		AuthorUserID:  authorID,
		IsOverride:    override,
		Source:        msg.GetSource(),
		ExternalID:    msg.GetExternalId(),
		TouchedFields: "[]",
		ShopID:        msg.GetShopId(),
		WarehouseID:   msg.GetWarehouseId(),
		// Trimmed: spaces alone are no username (the-buyers-username-is-optional).
		BuyerUsername: strings.TrimSpace(msg.GetBuyerUsername()),
		// The courier as the app converted it; 0 = it could not (the-app-converts-the-courier-to-a-channel-id).
		ShipmentChannelID: msg.GetShipmentChannelId(),
		// What the buyer paid, as the app read it; 0 = it could not see one (platform-total-is-required-at-finalize
		// checks it at Promote, never here).
		PlatformTotal: msg.GetPlatformTotal(),
		// As the app read them off the storefront; 0 = it could not see one.
		PlatformCreatedAt:        timeOrNil(msg.GetPlatformCreatedAtUnix()),
		PlatformShipmentDeadline: timeOrNil(msg.GetPlatformShipmentDeadlineUnix()),
		// The resi as the app read it, trimmed (the order's rule); unset = none yet.
		ReceiptCode: strings.TrimSpace(msg.GetReceiptCode()),
		// The marketplace the app read it on (an-extension-draft-carries-its-marketplace); UNSPECIFIED = '' = none.
		Marketplace: san_marketplace.ToText(msg.GetMarketplace()),
		Items:       draftItemModels(msg.GetItems()),
	}

	// The label file the side panel uploaded (the-panel-uploads-the-label-file); unset = none yet. Through the one
	// helper the merge and the edit use, so an empty document id carries no labels here either.
	draft.ReceiptDocumentID, draft.ReceiptFilename, draft.ReceiptMimeType = draftReceiptOf(msg.GetReceipt())

	// The marketplace's income breakdown (an-order-carries-its-marketplace-deductions), whole, when the app sent one;
	// unset = none yet (the three columns NULL).
	if msg.IncomeBreakdown != nil {
		draft.IncomeSubTotal, draft.IncomeTotal, draft.IncomeDeductions = incomeColumns(msg.GetIncomeBreakdown())
	}

	err := tx.Create(draft).Error
	if err != nil {
		return err
	}

	// THE DRAFT'S ONE ADDRESS ROW, in the draft's own transaction (one-address-per-order-and-per-draft) — always written,
	// empty fields and all, so every draft has exactly one. Names only: any region codes the app sent are discarded.
	draft.Address = &selling_service_models.OrderDraftAddress{
		CustomerName:  msg.GetCustomerName(),
		CustomerPhone: msg.GetCustomerPhone(),
	}
	setDraftAddress(draft.Address, msg.GetAddress())

	return saveDraftAddress(tx, draft)
}

// mergeDraft applies a re-push to a draft that already exists — the blanks-only rule (§6.5).
//
// Field by field: a name in `touched_fields` is skipped entirely, everything else takes what the app
// sent. Note this is NOT "fill only what is empty" — an untouched field the app has changed its mind
// about is genuinely updated, because the app is the authority on everything nobody here has claimed.
func mergeDraft(
	tx *gorm.DB,
	msg *sellingv1.OrderDraftPushRequest,
	authorID uint64,
	override bool,
	draft *selling_service_models.OrderDraft,
) error {
	touched := decodeTouched(draft.TouchedFields)

	// The buyer and the address are the draft's one address row — read under the draft's lock (taken by pushDraft), and
	// written back below with only the untouched parts changed.
	err := loadDraftAddress(tx, draft)
	if err != nil {
		return err
	}

	// The author follows the push (§6.3). A draft is personal and a colleague cannot pick one up, so
	// re-pushing under the right person's login is the ONLY way to hand a draft over — making this
	// the escape hatch that "personal" leans on, rather than an accident.
	updates := map[string]any{"author_user_id": authorID, "is_override": override}
	draft.AuthorUserID = authorID
	draft.IsOverride = override

	if !touched[draftFieldShopID] {
		updates["shop_id"] = msg.GetShopId()
		draft.ShopID = msg.GetShopId()
	}

	if !touched[draftFieldWarehouseID] {
		updates["warehouse_id"] = msg.GetWarehouseId()
		draft.WarehouseID = msg.GetWarehouseId()
	}

	if !touched[draftFieldCustomerName] {
		draft.Address.CustomerName = msg.GetCustomerName()
	}

	if !touched[draftFieldCustomerPhone] {
		draft.Address.CustomerPhone = msg.GetCustomerPhone()
	}

	if !touched[draftFieldBuyerUsername] {
		draft.BuyerUsername = strings.TrimSpace(msg.GetBuyerUsername())
		updates["buyer_username"] = draft.BuyerUsername
	}

	// The address is ONE field for this purpose, not six. Somebody who corrects a kecamatan has
	// corrected the address — letting a re-scrape rewrite the other parts around their fix
	// would leave a hybrid address that was never true anywhere.
	if !touched[draftFieldAddress] {
		setDraftAddress(draft.Address, msg.GetAddress())
	}

	err = saveDraftAddress(tx, draft)
	if err != nil {
		return err
	}

	if !touched[draftFieldShipmentChannel] {
		updates["shipment_channel_id"] = msg.GetShipmentChannelId()
		draft.ShipmentChannelID = msg.GetShipmentChannelId()
	}

	// What the buyer paid — the app's latest reading, unless a person has typed one.
	if !touched[draftFieldPlatformTotal] {
		updates["platform_total"] = msg.GetPlatformTotal()
		draft.PlatformTotal = msg.GetPlatformTotal()
	}

	// The platform's dates follow the same rule: the app's latest reading, unless a person has corrected one.
	if !touched[draftFieldPlatformCreatedAt] {
		draft.PlatformCreatedAt = timeOrNil(msg.GetPlatformCreatedAtUnix())
		updates["platform_created_at"] = draft.PlatformCreatedAt
	}

	if !touched[draftFieldPlatformShipmentDeadline] {
		draft.PlatformShipmentDeadline = timeOrNil(msg.GetPlatformShipmentDeadlineUnix())
		updates["platform_shipment_deadline"] = draft.PlatformShipmentDeadline
	}

	// The resi goes by PRESENCE, unlike the fields above: unset leaves it — an app that read no resi this time never
	// wipes one it sent before —, set writes it trimmed ("" clears), unless a person has corrected it (touched).
	if msg.ReceiptCode != nil && !touched[draftFieldReceiptCode] {
		draft.ReceiptCode = strings.TrimSpace(msg.GetReceiptCode())
		updates["receipt_code"] = draft.ReceiptCode
	}

	// The label file follows the resi's rules (the-panel-uploads-the-label-file): unset leaves the draft's file — a push
	// that sends none never wipes one —, set writes it (an empty document id removes it), unless a person attached,
	// replaced or removed it (touched).
	if msg.Receipt != nil && !touched[draftFieldReceipt] {
		setDraftReceipt(draft, msg.GetReceipt(), updates)
	}

	// The marketplace the app read the order on (an-extension-draft-carries-its-marketplace) goes by the resi's presence
	// rule, its UNSPECIFIED being the unset: not sent keeps the draft's, sent writes it. ⚠ No touched check, and none
	// to make: it is the tab's fact, never a person's edit — OrderDraftUpdate does not take it.
	if msg.GetMarketplace() != marketplacev1.Marketplace_MARKETPLACE_UNSPECIFIED {
		draft.Marketplace = san_marketplace.ToText(msg.GetMarketplace())
		updates["marketplace"] = draft.Marketplace
	}

	// The marketplace's income breakdown (an-order-carries-its-marketplace-deductions) goes by the marketplace's rule:
	// unset keeps the draft's as stored; set replaces it WHOLE — subtotal, total and every line from this one push, in
	// this one UPDATE, so no reader ever sees two pushes' halves together. ⚠ No touched check: it is the marketplace's
	// read, never a person's edit — OrderDraftUpdate does not take it.
	if msg.IncomeBreakdown != nil {
		draft.IncomeSubTotal, draft.IncomeTotal, draft.IncomeDeductions = incomeColumns(msg.GetIncomeBreakdown())
		updates["income_sub_total"] = draft.IncomeSubTotal
		updates["income_total"] = draft.IncomeTotal
		updates["income_deductions"] = draft.IncomeDeductions
	}

	err = tx.
		Model(&selling_service_models.OrderDraft{}).
		Where("id = ?", draft.ID).
		Updates(withUpdatedAt(updates)).
		Error
	if err != nil {
		return err
	}

	// The lines are replaced wholesale, or not at all. Untouched means no person's correction exists to
	// lose, so the app's latest scrape simply replaces what its previous one said — including lines
	// it no longer sees, which is how a removed line disappears rather than lingering.
	if touched[draftFieldItems] {
		return tx.
			Where("draft_id = ?", draft.ID).
			Order("id").
			Find(&draft.Items).
			Error
	}

	err = tx.
		Where("draft_id = ?", draft.ID).
		Delete(&selling_service_models.OrderDraftItem{}).
		Error
	if err != nil {
		return err
	}

	draft.Items = draftItemModels(msg.GetItems())
	if len(draft.Items) == 0 {
		return nil
	}

	for i := range draft.Items {
		draft.Items[i].DraftID = draft.ID
	}

	return tx.Create(&draft.Items).Error
}
