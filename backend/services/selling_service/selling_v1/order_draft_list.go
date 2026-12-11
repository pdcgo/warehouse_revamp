package selling_v1

import (
	"context"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// OrderDraftList returns the CALLER'S OWN drafts in the scoped team, newest first, paginated (#192).
//
// ⚠ Two narrowings, and they are not the same thing. `team_id` is the authorization SCOPE, checked by
// the interceptor; `author_user_id` is a filter this handler applies on top, because a draft is
// personal working state (§6.3). Dropping the scope to "make it personal" would leave a team-level
// role policy evaluated against the root team — a dead letter authorizing nobody.
//
// Paginated, and not as a formality: drafts never expire (§6.7), and an app pushing continuously
// fills this list far faster than a person ever would.
func (s *Service) OrderDraftList(
	ctx context.Context,
	req *connect.Request[sellingv1.OrderDraftListRequest],
) (*connect.Response[sellingv1.OrderDraftListResponse], error) {
	authorID, err := draftAuthor(ctx)
	if err != nil {
		return nil, err
	}

	page := req.Msg.GetPage()

	query := s.db.
		WithContext(ctx).
		Model(&selling_service_models.OrderDraft{}).
		Where("team_id = ? AND author_user_id = ?", req.Msg.GetTeamId(), authorID)

	// One app's drafts, or all of them. Server-side because the list is paginated — filtering the
	// loaded page in the client would narrow one page and report the unfiltered total beside it.
	if source := req.Msg.GetFilter().GetSource(); source != "" {
		query = query.Where("source = ?", source)
	}

	// The shop the draft is for (the-drafts-list-searches-and-filters-by-shop). 0 = every shop. The team scope above
	// still holds, so another team's shop simply lists nothing.
	if shopID := req.Msg.GetFilter().GetShopId(); shopID != 0 {
		query = query.Where("shop_id = ?", shopID)
	}

	// Free text over the order number, the buyer's name, phone and username, the resi and the lines' product titles —
	// orderDraftSearchMatch. Trimmed here: a term of spaces is no search, not a search for spaces.
	term := strings.TrimSpace(req.Msg.GetFilter().GetSearch())
	if term != "" {
		clause, args := orderDraftSearchMatch(term)
		query = query.Where(clause, args)
	}

	// THE READY COUNT IS THE SET'S, not the page's (#16, the-draft-summary-is-three-cards): the same narrowed
	// query, held to the list's readiness rule. The source, the shop and the search above narrow it exactly as they
	// narrow the total and the page — the cards follow the filters, as the order list's do.
	// A Session, so these conditions never leak back into `query` —
	// and run FIRST, before Count/Order/Offset write into the statement the Session would copy.
	var ready int64

	err = readyDrafts(query.Session(&gorm.Session{})).
		Count(&ready).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	var total int64

	err = query.Count(&total).Error
	if err != nil {
		return nil, dbError(err)
	}

	var drafts []selling_service_models.OrderDraft

	offset := int((page.GetPage() - 1) * page.GetLimit())

	err = query.
		Order(draftOrderClause(req.Msg.GetSort())).
		Offset(offset).
		Limit(int(page.GetLimit())).
		Find(&drafts).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	counts, err := s.draftItemCounts(ctx, drafts)
	if err != nil {
		return nil, dbError(err)
	}

	// The buyer each row names (and draftGaps reads): the page's address rows, in one query.
	err = attachDraftAddresses(s.db.WithContext(ctx), drafts)
	if err != nil {
		return nil, dbError(err)
	}

	protoDrafts := make([]*sellingv1.OrderDraft, 0, len(drafts))

	for i := range drafts {
		draft := draftToProto(&drafts[i])
		draft.ItemCount = counts[drafts[i].ID]

		protoDrafts = append(protoDrafts, draft)
	}

	items, ids := draftListItems(protoDrafts, req.Msg.GetDataRequest())

	return connect.NewResponse(&sellingv1.OrderDraftListResponse{
		Items: items,
		Ids:   ids,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page.GetPage(),
			TotalPage:   totalPages(total, page.GetLimit()),
			TotalItems:  uint64(total),
		},
		ReadyCount: uint64(ready),
	}), nil
}

// readyDrafts narrows a draft query to the drafts with nothing left before Create — the SQL twin of the frontend's
// draftGaps (features/orderDrafts/draftReadiness.ts), rule for rule, minus the stock check only the order form can make.
// ⚠ A gap added there that a stored field can answer belongs here too, or the card and the rows disagree.
//
// NO MAPPING (the-drafts-list-counts-no-mapping): a draft stores none (a-draft-stores-no-mapping), so its lines are
// mapped in the order form at Create and no line keeps a draft from Ready. The buyer's name and the address line are
// the draft's one address row's; the courier is `shipment_channel_id` (no-order-without-a-courier).
func readyDrafts(query *gorm.DB) *gorm.DB {
	return query.
		Where("shop_id <> 0").
		Where("warehouse_id <> 0").
		Where("EXISTS (SELECT 1 FROM order_draft_addresses a WHERE a.order_draft_id = order_drafts.id"+
			" AND a.customer_name <> '' AND a.address_line <> '')").
		Where("shipment_channel_id <> 0").
		Where("platform_created_at IS NOT NULL AND platform_created_at > to_timestamp(0)").
		Where("platform_total > 0").
		Where("source <> ?", draftSourceManual).
		Where("EXISTS (SELECT 1 FROM order_draft_items i WHERE i.draft_id = order_drafts.id)")
}

// draftItemCounts answers "how much work is left on each of these" in ONE query.
//
// The list returns no lines, so this is the only thing on the list screen that says how far along a
// draft is — and it is aggregated in the database rather than by loading every draft's lines, which
// would be the slow query pagination exists to prevent. One query for the whole page, not one per
// draft: the N+1 here would be a query per row of every page anybody ever opens.
func (s *Service) draftItemCounts(
	ctx context.Context,
	drafts []selling_service_models.OrderDraft,
) (map[uint64]uint32, error) {
	counts := map[uint64]uint32{}

	if len(drafts) == 0 {
		return counts, nil
	}

	ids := make([]uint64, 0, len(drafts))
	for i := range drafts {
		ids = append(ids, drafts[i].ID)
	}

	var rows []struct {
		DraftID uint64
		Total   uint32
	}

	err := s.db.
		WithContext(ctx).
		Model(&selling_service_models.OrderDraftItem{}).
		Select("draft_id, COUNT(*) AS total").
		Where("draft_id IN ?", ids).
		Group("draft_id").
		Scan(&rows).
		Error
	if err != nil {
		return nil, err
	}

	for _, row := range rows {
		counts[row.DraftID] = row.Total
	}

	return counts, nil
}
