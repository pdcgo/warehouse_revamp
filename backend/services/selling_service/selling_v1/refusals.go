package selling_v1

import (
	"errors"
	"fmt"
	"strings"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// HOW selling_service REFUSES — one helper per SellingServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.selling.<case>`.
// A refusal sent any other way fails san_refusal's guard test.
//
// Two refusals are not here: a used order key (order_idempotency_key.go keyUsed) carries inventory's
// InventoryServiceError (`order_transaction_refused`, KEY_USED — a-used-key-reads-as-inventorys-refusal), and the
// take's own refusal passes through as inventory sent it, its wrapper included (takeError). A warehouse fee refusal
// passes through as warehouse_service sent it, its own wrapper included (priceWarehouseFee).

func refuse(code connect.Code, sentence error, err *sellingv1.SellingServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// ── orders ──

func orderNotFound() error {
	return refuse(connect.CodeNotFound, errOrderMissing, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderNotFound{OrderNotFound: &sellingv1.OrderNotFoundError{}},
	})
}

// orderAlreadyCancelled and orderOnlyPendingCancels keep the transition's error as it came as their sentence.
func orderAlreadyCancelled(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderAlreadyCancelled{
			OrderAlreadyCancelled: &sellingv1.OrderAlreadyCancelledError{},
		},
	})
}

func orderOnlyPendingCancels(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderOnlyPendingCancels{
			OrderOnlyPendingCancels: &sellingv1.OrderOnlyPendingCancelsError{},
		},
	})
}

// orderStockCounted is the cancel refused by a stock count: the warehouse's own sentence as the message, the count and
// the rack it holds as the case.
func orderStockCounted(lock *StockLock) error {
	return refuse(connect.CodeFailedPrecondition, errors.New(lock.Reason), &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderStockCounted{
			OrderStockCounted: &sellingv1.OrderStockCountedError{CountId: lock.SessionID, RackCode: lock.RackCode},
		},
	})
}

// keyRefusal is keyShapeError (order_idempotency_key.go) said as a refusal — nil when the key's shape is right.
func keyRefusal(key string) error {
	shape := keyShapeError(key)

	switch {
	case shape == nil:
		return nil
	case errors.Is(shape, errOrderReservedKey):
		return refuse(connect.CodeInvalidArgument, shape, &sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_OrderKeyReserved{OrderKeyReserved: &sellingv1.OrderKeyReservedError{}},
		})
	default:
		return refuse(connect.CodeInvalidArgument, shape, &sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_OrderKeyMissing{OrderKeyMissing: &sellingv1.OrderKeyMissingError{}},
		})
	}
}

func orderNoShop() error {
	return refuse(connect.CodeInvalidArgument, errOrderNoShop, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderNoShop{OrderNoShop: &sellingv1.OrderNoShopError{}},
	})
}

func orderNoWarehouse() error {
	return refuse(connect.CodeInvalidArgument, errOrderNoWarehouse, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderNoWarehouse{OrderNoWarehouse: &sellingv1.OrderNoWarehouseError{}},
	})
}

func orderNoCustomer() error {
	return refuse(connect.CodeInvalidArgument, errOrderNoCustomer, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderNoCustomer{OrderNoCustomer: &sellingv1.OrderNoCustomerError{}},
	})
}

func orderNoCourier() error {
	return refuse(connect.CodeInvalidArgument, errOrderNoCourier, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderNoCourier{OrderNoCourier: &sellingv1.OrderNoCourierError{}},
	})
}

func orderNoPlatformDate() error {
	return refuse(connect.CodeInvalidArgument, errOrderNoPlatformDate, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderNoPlatformDate{
			OrderNoPlatformDate: &sellingv1.OrderNoPlatformDateError{},
		},
	})
}

func orderNoPlatformTotal() error {
	return refuse(connect.CodeInvalidArgument, errOrderNoPlatformTotal, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderNoPlatformTotal{
			OrderNoPlatformTotal: &sellingv1.OrderNoPlatformTotalError{},
		},
	})
}

func orderNoLines() error {
	return refuse(connect.CodeInvalidArgument, errOrderNoItems, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderNoLines{OrderNoLines: &sellingv1.OrderNoLinesError{}},
	})
}

func orderLineIncomplete() error {
	return refuse(connect.CodeInvalidArgument, errOrderBadLine, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderLineIncomplete{
			OrderLineIncomplete: &sellingv1.OrderLineIncompleteError{},
		},
	})
}

// lineProduct is a request line's product as a refusal names it: its code, else its name, else its id.
func lineProduct(item *sellingv1.OrderItem) string {
	if code := strings.TrimSpace(item.GetProductCode()); code != "" {
		return code
	}

	if name := strings.TrimSpace(item.GetName()); name != "" {
		return name
	}

	return fmt.Sprintf("product %d", item.GetProductId())
}

func orderLinesDisagree(item *sellingv1.OrderItem, sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderLinesDisagree{
			OrderLinesDisagree: &sellingv1.OrderLinesDisagreeError{
				ProductId: item.GetProductId(),
				Product:   lineProduct(item),
			},
		},
	})
}

func orderLineTooMany(item *sellingv1.OrderItem, sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderLineTooMany{
			OrderLineTooMany: &sellingv1.OrderLineTooManyError{ProductId: item.GetProductId(), Product: lineProduct(item)},
		},
	})
}

// creditLimitReached names the creditor by `creditor` — its name, or "team #<id>" when it could not be named.
func creditLimitReached(block *CreditBlock, creditor string) error {
	sentence := fmt.Errorf("credit limit reached with %s: %s owed of a %s limit — settle before ordering again",
		creditor, san_money.Text(block.Debt), san_money.Text(block.Limit))

	return refuse(connect.CodeFailedPrecondition, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_CreditLimitReached{
			CreditLimitReached: &sellingv1.CreditLimitReachedError{
				CreditorTeamId: block.CreditorTeamID,
				CreditorName:   creditor,
				Debt:           block.Debt,
				Limit:          block.Limit,
			},
		},
	})
}

// orderNoReturnWarehouse names the ordering team by `team` — its name, or "team #<id>" when it could not be named.
func orderNoReturnWarehouse(teamID uint64, team string) error {
	return refuse(connect.CodeFailedPrecondition, fmt.Errorf("%s %w", team, errOrderNoReturnWarehouse),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_OrderNoReturnWarehouse{
				OrderNoReturnWarehouse: &sellingv1.OrderNoReturnWarehouseError{TeamId: teamID, TeamName: team},
			},
		})
}

// returnMapMissing names every borrowed product with no return map — `products` are their labels, in `ids`' order.
func returnMapMissing(ids []uint64, products []string) error {
	return refuse(connect.CodeFailedPrecondition, fmt.Errorf("%w: %s", errReturnMapMissing, strings.Join(products, ", ")),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnMapMissing{
				ReturnMapMissing: &sellingv1.ReturnMapMissingError{ProductIds: ids, Products: products},
			},
		})
}

func orderShopOtherMarketplace(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderShopOtherMarketplace{
			OrderShopOtherMarketplace: &sellingv1.OrderShopOtherMarketplaceError{},
		},
	})
}

func moneySortForAWarehouse() error {
	return refuse(connect.CodeInvalidArgument, errMoneySortForAWarehouse, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_MoneySortForAWarehouse{
			MoneySortForAWarehouse: &sellingv1.MoneySortForAWarehouseError{},
		},
	})
}

func noteBlank() error {
	return refuse(connect.CodeInvalidArgument, errNoteBlank, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_NoteBlank{NoteBlank: &sellingv1.NoteBlankError{}},
	})
}

func receiptNothingAsked() error {
	return refuse(connect.CodeInvalidArgument, errReceiptNothingAsked, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ReceiptNothingAsked{
			ReceiptNothingAsked: &sellingv1.ReceiptNothingAskedError{},
		},
	})
}

func receiptFrozen(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ReceiptFrozen{ReceiptFrozen: &sellingv1.ReceiptFrozenError{}},
	})
}

// ── drafts ──

func draftNotFound() error {
	return refuse(connect.CodeNotFound, errDraftMissing, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_DraftNotFound{DraftNotFound: &sellingv1.DraftNotFoundError{}},
	})
}

func draftAlreadyPlaced() error {
	return refuse(connect.CodeAborted, errDraftAlreadyPlaced, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_DraftAlreadyPlaced{DraftAlreadyPlaced: &sellingv1.DraftAlreadyPlacedError{}},
	})
}

func draftLineForeign() error {
	return refuse(connect.CodeInvalidArgument, errDraftLineForeign, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_DraftLineForeign{DraftLineForeign: &sellingv1.DraftLineForeignError{}},
	})
}

func incomeNameBlank() error {
	return refuse(connect.CodeInvalidArgument, errIncomeNameBlank, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_IncomeNameBlank{IncomeNameBlank: &sellingv1.IncomeNameBlankError{}},
	})
}

// incomeUnbalanced is a breakdown whose subtotal and deductions (their sum) do not make its total, the three figures
// named.
func incomeUnbalanced(subTotal, deductions, total float64) error {
	sentence := fmt.Errorf("the marketplace's income breakdown does not add up: its subtotal %s and its deductions %s "+
		"make %s, but its total is %s",
		san_money.Text(subTotal), san_money.Text(deductions), san_money.Text(subTotal+deductions), san_money.Text(total))

	return refuse(connect.CodeInvalidArgument, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_IncomeUnbalanced{
			IncomeUnbalanced: &sellingv1.IncomeUnbalancedError{SubTotal: subTotal, Deductions: deductions, Total: total},
		},
	})
}

// ── the return accept ──

func returnAcceptedByRoot() error {
	return refuse(connect.CodeInvalidArgument, errReturnAcceptedByRoot, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ReturnAcceptedByRoot{
			ReturnAcceptedByRoot: &sellingv1.ReturnAcceptedByRootError{},
		},
	})
}

// returnUnmapped names every borrowed product the selling team has not mapped, each by its label.
func returnUnmapped(products []string) error {
	return refuse(connect.CodeFailedPrecondition, fmt.Errorf("%w: %s", errReturnUnmapped, strings.Join(products, ", ")),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnUnmapped{
				ReturnUnmapped: &sellingv1.ReturnUnmappedError{Products: products},
			},
		})
}

func returnNoTake() error {
	return refuse(connect.CodeFailedPrecondition, errReturnNoTake, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ReturnNoTake{ReturnNoTake: &sellingv1.ReturnNoTakeError{}},
	})
}

func returnNoReturnWarehouse() error {
	return refuse(connect.CodeFailedPrecondition, errReturnNoReturnWarehouse, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ReturnNoReturnWarehouse{
			ReturnNoReturnWarehouse: &sellingv1.ReturnNoReturnWarehouseError{},
		},
	})
}

// returnElsewhere names the selling team's return warehouse by `warehouse` — its name, or "warehouse #<id>".
func returnElsewhere(warehouseID uint64, warehouse string) error {
	sentence := fmt.Errorf("this return goes to %s — only the selling team's return warehouse accepts it; the parcel "+
		"waits here until it is carried there", warehouse)

	return refuse(connect.CodeFailedPrecondition, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ReturnElsewhere{
			ReturnElsewhere: &sellingv1.ReturnElsewhereError{WarehouseId: warehouseID, WarehouseName: warehouse},
		},
	})
}

func returnLineCountedTwice(orderItemID uint64) error {
	return refuse(connect.CodeInvalidArgument,
		fmt.Errorf("%w — order line %d is counted twice", errReturnCountEveryLine, orderItemID),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnLineCountedTwice{
				ReturnLineCountedTwice: &sellingv1.ReturnLineCountedTwiceError{OrderItemId: orderItemID},
			},
		})
}

func returnLineNotCounted(item *selling_service_models.OrderItem) error {
	return refuse(connect.CodeInvalidArgument,
		fmt.Errorf("%w — %s is not counted", errReturnCountEveryLine, lineLabel(*item)),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnLineNotCounted{
				ReturnLineNotCounted: &sellingv1.ReturnLineNotCountedError{OrderItemId: item.ID, Product: lineLabel(*item)},
			},
		})
}

func returnLineOver(item *selling_service_models.OrderItem, broken, missing uint32) error {
	return refuse(connect.CodeInvalidArgument,
		fmt.Errorf("%d broken and %d missing of %s, but the order has %d", broken, missing, lineLabel(*item),
			item.Quantity),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnLineOver{
				ReturnLineOver: &sellingv1.ReturnLineOverError{
					OrderItemId: item.ID,
					Product:     lineLabel(*item),
					Broken:      broken,
					Missing:     missing,
					Quantity:    item.Quantity,
				},
			},
		})
}

func returnRackTwice(item *selling_service_models.OrderItem, rackID uint64) error {
	return refuse(connect.CodeInvalidArgument,
		fmt.Errorf("%s names rack %d twice — put each rack once", lineLabel(*item), rackID),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnRackTwice{
				ReturnRackTwice: &sellingv1.ReturnRackTwiceError{
					OrderItemId: item.ID,
					Product:     lineLabel(*item),
					RackId:      rackID,
				},
			},
		})
}

func returnSoundOffRack(item *selling_service_models.OrderItem, sound uint32, placed uint64) error {
	return refuse(connect.CodeInvalidArgument,
		fmt.Errorf("%d sound units of %s, %d on racks — every sound unit goes on a rack", sound, lineLabel(*item), placed),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnSoundOffRack{
				ReturnSoundOffRack: &sellingv1.ReturnSoundOffRackError{
					OrderItemId: item.ID,
					Product:     lineLabel(*item),
					Sound:       sound,
					Placed:      placed,
				},
			},
		})
}

func returnLineForeign(orderItemID uint64) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("order line %d is not one of this order's lines", orderItemID),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnLineForeign{
				ReturnLineForeign: &sellingv1.ReturnLineForeignError{OrderItemId: orderItemID},
			},
		})
}

func returnAlreadyAccepted() error {
	return refuse(connect.CodeFailedPrecondition, errors.New("this return is already accepted"),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnAlreadyAccepted{
				ReturnAlreadyAccepted: &sellingv1.ReturnAlreadyAcceptedError{},
			},
		})
}

func returnUnclaimed(status string) error {
	return refuse(connect.CodeFailedPrecondition, fmt.Errorf("%w — this order is %s", errReturnNotClaimed, status),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnNotClaimed{
				ReturnNotClaimed: &sellingv1.ReturnNotClaimedError{Status: status},
			},
		})
}

// ── order tags ── (each keeps the tag rule's error as it came as its sentence)

func orderTagNotFound() error {
	return refuse(connect.CodeNotFound, errOrderTagMissing, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderTagNotFound{OrderTagNotFound: &sellingv1.OrderTagNotFoundError{}},
	})
}

func orderTagNameEmpty(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderTagNameEmpty{OrderTagNameEmpty: &sellingv1.OrderTagNameEmptyError{}},
	})
}

func orderTagNameTaken(sentence error) error {
	return refuse(connect.CodeAlreadyExists, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderTagNameTaken{OrderTagNameTaken: &sellingv1.OrderTagNameTakenError{}},
	})
}

func orderTagNotSystem(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_OrderTagNotSystem{OrderTagNotSystem: &sellingv1.OrderTagNotSystemError{}},
	})
}

// ── return maps ──

func returnMapProductNotFound(productID uint64) error {
	return refuse(connect.CodeNotFound,
		fmt.Errorf("product %d does not exist, so it cannot be mapped for returns", productID),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnMapProductNotFound{
				ReturnMapProductNotFound: &sellingv1.ReturnMapProductNotFoundError{ProductId: productID},
			},
		})
}

func returnMapOwnProduct(productID uint64, product string) error {
	return refuse(connect.CodeFailedPrecondition,
		fmt.Errorf("%s is this team's own product — only another team's product is mapped for returns", product),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnMapOwnProduct{
				ReturnMapOwnProduct: &sellingv1.ReturnMapOwnProductError{ProductId: productID, Product: product},
			},
		})
}

func returnMapNotOwn(productID uint64, product string) error {
	return refuse(connect.CodeFailedPrecondition,
		fmt.Errorf("%s is not one of this team's products — a return can only come back as your own", product),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ReturnMapNotOwn{
				ReturnMapNotOwn: &sellingv1.ReturnMapNotOwnError{ProductId: productID, Product: product},
			},
		})
}

// ── shops ──

func shopNotFound() error {
	return refuse(connect.CodeNotFound, errShopMissing, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ShopNotFound{ShopNotFound: &sellingv1.ShopNotFoundError{}},
	})
}

func shopCodeTaken() error {
	return refuse(connect.CodeAlreadyExists, errors.New("a shop with this code already exists in the team"),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ShopCodeTaken{ShopCodeTaken: &sellingv1.ShopCodeTakenError{}},
		})
}

func shopPrimaryFiltersClash() error {
	return refuse(connect.CodeInvalidArgument,
		errors.New("a shop cannot both have this primary cs and have none — pick one filter"),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ShopPrimaryFiltersClash{
				ShopPrimaryFiltersClash: &sellingv1.ShopPrimaryFiltersClashError{},
			},
		})
}

// shopCodeHeldOnReopen is the reopen refused in the person's words: the code, and the open shop holding it when it is
// known (holder nil: it could not be read).
func shopCodeHeldOnReopen(shop, holder *selling_service_models.Shop) error {
	held := &sellingv1.ShopCodeHeldOnReopenError{ShopName: shop.Name, ShopCode: shop.ShopCode}

	sentence := fmt.Errorf("%s cannot reopen: an open shop of the team holds the code %s — rename one, then reopen",
		shop.Name, shop.ShopCode)

	if holder != nil {
		held.HolderName = holder.Name
		sentence = fmt.Errorf("%s cannot reopen: the open shop %s holds the code %s — rename one, then reopen",
			shop.Name, holder.Name, shop.ShopCode)
	}

	return refuse(connect.CodeFailedPrecondition, sentence, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ShopCodeHeldOnReopen{ShopCodeHeldOnReopen: held},
	})
}

func shopClosedForEdit() error {
	return refuse(connect.CodeFailedPrecondition, errShopClosedForEdit, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ShopClosedForEdit{ShopClosedForEdit: &sellingv1.ShopClosedForEditError{}},
	})
}

func shopURLTooLong() error {
	return refuse(connect.CodeInvalidArgument, errShopURLTooLong, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ShopUrlTooLong{ShopUrlTooLong: &sellingv1.ShopUrlTooLongError{}},
	})
}

func shopURLNotALink() error {
	return refuse(connect.CodeInvalidArgument, errShopURLNotALink, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ShopUrlNotALink{ShopUrlNotALink: &sellingv1.ShopUrlNotALinkError{}},
	})
}

func shopUserNotGranted() error {
	return refuse(connect.CodeFailedPrecondition, errNotGranted, &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_ShopUserNotGranted{ShopUserNotGranted: &sellingv1.ShopUserNotGrantedError{}},
	})
}

// shopClosed is new selling on a closed shop, naming it (a-closed-shop-refuses-only-new-selling).
func shopClosed(shopID uint64, name string) error {
	return refuse(connect.CodeFailedPrecondition, fmt.Errorf("%s: %w", name, errShopClosed),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_ShopClosed{
				ShopClosed: &sellingv1.ShopClosedError{ShopId: shopID, ShopName: name},
			},
		})
}

func grantNotMember(userID uint64) error {
	return refuse(connect.CodeFailedPrecondition, fmt.Errorf("user %d %w", userID, errGrantNotMember),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_GrantNotMember{GrantNotMember: &sellingv1.GrantNotMemberError{UserId: userID}},
		})
}

func grantSuspended(userID uint64) error {
	return refuse(connect.CodeFailedPrecondition, fmt.Errorf("user %d %w", userID, errGrantSuspended),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_GrantSuspended{GrantSuspended: &sellingv1.GrantSuspendedError{UserId: userID}},
		})
}

// ── the order analytic ──

func metricMoneyHidden(field string) error {
	return refuse(connect.CodeInvalidArgument,
		fmt.Errorf("a warehouse reads the orders it ships without their money — %s cannot be sorted by", field),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_MetricMoneyHidden{
				MetricMoneyHidden: &sellingv1.MetricMoneyHiddenError{Field: field},
			},
		})
}

func metricFieldUnknown(field string) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("%s is read from no report column", field),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_MetricFieldUnknown{
				MetricFieldUnknown: &sellingv1.MetricFieldUnknownError{Field: field},
			},
		})
}

func windowFromNotADay(value string) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("from is not a day: %q", value), &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_WindowFromNotADay{WindowFromNotADay: &sellingv1.WindowFromNotADayError{Value: value}},
	})
}

func windowToNotADay(value string) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("to is not a day: %q", value), &sellingv1.SellingServiceError{
		Err: &sellingv1.SellingServiceError_WindowToNotADay{WindowToNotADay: &sellingv1.WindowToNotADayError{Value: value}},
	})
}

func windowBackwards() error {
	return refuse(connect.CodeInvalidArgument, errors.New("the window's from must not be after its to"),
		&sellingv1.SellingServiceError{
			Err: &sellingv1.SellingServiceError_WindowBackwards{WindowBackwards: &sellingv1.WindowBackwardsError{}},
		})
}
