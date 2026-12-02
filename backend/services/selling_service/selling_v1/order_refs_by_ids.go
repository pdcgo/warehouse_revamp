package selling_v1

import (
	"context"
	"strconv"
	"strings"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// OrderRefsByIds implements [sellingv1connect.OrderServiceHandler].
//
// THE SETTLEMENT LIST'S REFS (the-settlement-list-reads-each-orders-ref-and-shop): the marketplace reference of each order
// on one page of the settlement list. Selling owns the ref and settlement never stores a copy, so the list asks here once
// per page and always reads the ref as it is now — one corrected on the order shows on the list's next load.
//
// THE SCOPE is the settlement list's own: the SELLING team that placed the order (`orders.team_id`), whose accounts that
// list holds. Another team's order, or no such order, is left out of the answer; the two read alike, so ids cannot be
// probed. An order placed before the ref was required answers its "" — present, so the screen tells it from an order it
// was not told about.
//
// ONE statement whatever the count — the orders by primary key, narrowed to the team.
func (s *Service) OrderRefsByIds(
	ctx context.Context,
	req *connect.Request[sellingv1.OrderRefsByIdsRequest],
) (*connect.Response[sellingv1.OrderRefsByIdsResponse], error) {
	ids := req.Msg.GetOrderIds()

	var orders []selling_service_models.Order

	err := s.db.
		WithContext(ctx).
		Model(&selling_service_models.Order{}).
		Select("id", "order_external_ref_id").
		Where("id = ANY(CAST(? AS bigint[]))", orderRefIDArray(ids)).
		Where("team_id = ?", req.Msg.GetTeamId()).
		Find(&orders).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	refOf := make(map[uint64]string, len(orders))
	for _, order := range orders {
		refOf[order.ID] = order.OrderExternalRefID
	}

	res := &sellingv1.OrderRefsByIdsResponse{Refs: make([]*sellingv1.OrderRef, 0, len(orders))}

	// In the asked order — the list's — and only what was found.
	for _, id := range ids {
		ref, found := refOf[id]
		if !found {
			continue
		}

		res.Refs = append(res.Refs, &sellingv1.OrderRef{OrderId: id, OrderExternalRefId: ref})
	}

	return connect.NewResponse(res), nil
}

// orderRefIDArray is the asked ids as ONE Postgres array literal (`{7,9}`): one bind parameter whatever the page's size,
// so every page of the list runs the same prepared statement.
func orderRefIDArray(ids []uint64) string {
	parts := make([]string, 0, len(ids))
	for _, id := range ids {
		parts = append(parts, strconv.FormatUint(id, 10))
	}

	return "{" + strings.Join(parts, ",") + "}"
}
