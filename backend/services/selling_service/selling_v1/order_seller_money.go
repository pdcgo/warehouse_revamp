package selling_v1

import (
	"errors"
	"strconv"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// THE SELLER'S MONEY GOES TO THE SELLER (a-warehouse-sees-no-seller-money): a warehouse reading an order — the one that
// ships it, or the selling team's return warehouse (orderReaders) — reads none of the seller's money, and the SERVICE
// leaves it unset, so it never crosses the network. The rule the order metrics already keep, kept by every order read
// and every answer carrying an order: OrderList, OrderDetail, OrderStat, OrderExport, and the writes that answer the
// order (OrderReturnAccept is a warehouse's).
//
// DECIDED PER ORDER, from the order's own selling team: the root team reads every order's money, as it reads every order
// (readsEveryTeam); any other reader reads the money of the orders IT sold, and of no other. A selling team reads only
// its own orders, so it reads exactly what it read before; a warehouse never sold one, so it reads none. No team type
// is asked of team_service — the order already names its seller, and a page mixing both ends could not be told apart
// any other way.
//
// The seller's money, left out: `goods_cost`, `total_cost`, `platform_total`, the marketplace's `income_breakdown`, and
// each line's `unit_cost`, `total`, `unit_cost_with_markup` and `markup_total`. The warehouse's OWN money stays — the
// order's `warehouse_fee` is what it charges (a-warehouse-sees-its-own-fee-amount).
//
// ⚠ "UNSET" ON THE WIRE: the three order figures and `unit_cost` are plain doubles, so unset is their 0 — never sent; the
// breakdown and the three optional line figures are absent. A warehouse screen draws none of them
// (the-two-ends-are-two-screens), so it never has to tell "not yours" from 0.

// readsSellerMoney is whether a reader scoped to `reader` reads order o's seller money: the root team, or o's own
// selling team.
func readsSellerMoney(reader uint64, o *selling_service_models.Order) bool {
	return readsEveryTeam(reader) || o.TeamID == reader
}

// sellerMoneyRows is readsSellerMoney as SQL on `orders`, for a figure SUMMED over orders (OrderStat): every row for the
// root team, else the reader's own orders. Parenthesised, so it ANDs safely into any FILTER. The team id is a number
// formatted here, never request text, so it is safe as a literal.
func sellerMoneyRows(reader uint64) string {
	if readsEveryTeam(reader) {
		return "TRUE"
	}

	return "(orders.team_id = " + strconv.FormatUint(reader, 10) + ")"
}

// errMoneySortForAWarehouse refuses a money sort that would rank orders by a figure the reader may not see — as the order
// metrics refuse a warehouse's money sort (a-warehouse-sees-no-seller-money: "a sort on a money field · refused,
// InvalidArgument"). The order of a page sorted by the seller's total is that total, told by its rank.
var errMoneySortForAWarehouse = errors.New(
	"a warehouse reads the orders it ships without the seller's money — they cannot be sorted by total or platform total")

// isMoneySort is whether a list sort orders rows by the seller's money: TOTAL (`total_cost`) or PLATFORM TOTAL (the
// sale — orderSale). The order id is not money.
func isMoneySort(sort *sellingv1.OrderListFilterSort) bool {
	s, ok := sort.GetS().(*sellingv1.OrderListFilterSort_Order)
	if !ok {
		return false
	}

	return s.Order == sellingv1.OrderRowSort_ORDER_ROW_SORT_TOTAL ||
		s.Order == sellingv1.OrderRowSort_ORDER_ROW_SORT_PLATFORM_TOTAL
}

// refuseMoneySortOfOthers refuses a money-sorted page holding an order whose money the reader does not read — a
// warehouse's, since a selling team's pages hold only its own orders and the root team reads every order's money. An
// empty page ranks nothing, and answers as it is.
func refuseMoneySortOfOthers(
	sort *sellingv1.OrderListFilterSort,
	reader uint64,
	orders []selling_service_models.Order,
) error {
	if !isMoneySort(sort) {
		return nil
	}

	for i := range orders {
		if !readsSellerMoney(reader, &orders[i]) {
			return connect.NewError(connect.CodeInvalidArgument, errMoneySortForAWarehouse)
		}
	}

	return nil
}
