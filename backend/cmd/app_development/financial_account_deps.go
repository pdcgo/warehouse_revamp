package main

import (
	"context"
	"errors"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
)

// financialAccountShops answers financial_account's ShopChecker — whether a shop is a live shop of the team —
// by asking the shop, ShopAccessCheck over Connect under the CALLER's token (NewShopClient forwards it). A
// client, not the handler in-process, for the reason NewShopClient gives: when the shop moves to its own
// service, only the client's target changes.
type financialAccountShops struct {
	shops sellingv1connect.ShopServiceClient
}

// errShopClosedForLink is a CLOSED shop asked for a new account link. Not a refusal — it never reaches a person:
// FinancialAccountShopSet answers its own errShopNotTeams for ANY ShopOfTeam error — so a plain error, no Connect code
// (each-service-declares-its-refusals-as-one-error-oneof: a refusal is what a person meets).
var errShopClosedForLink = errors.New("shop not found")

func NewFinancialAccountShopChecker(shops sellingv1connect.ShopServiceClient) financial_account_v1.ShopChecker {
	return &financialAccountShops{shops: shops}
}

// ShopOfTeam — ShopAccessCheck answers NotFound for another team's shop, which is exactly the refusal ShopSet needs.
// A CLOSED shop it answers, with its status, and leaves the verdict to the caller
// (a-closed-shop-refuses-only-new-selling); linking an account to a closed shop is refused here
// (a-closed-shop-takes-no-new-account-link) — a new link is not a payout still running — so this adapter answers it
// errShopClosedForLink, which ShopSet answers as its own not-the-team's-shop refusal. Links made while it was open
// stay. Whether the CALLER has access to the shop
// is not the question here; the account's policy already decided they may move the team's money.
func (c *financialAccountShops) ShopOfTeam(ctx context.Context, teamID, shopID uint64) error {
	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return errors.New("no caller to ask the shop as")
	}

	resp, err := c.shops.ShopAccessCheck(ctx, connect.NewRequest(&sellingv1.ShopAccessCheckRequest{
		TeamId: teamID,
		ShopId: shopID,
		UserId: identity.GetIdentityId(),
	}))
	if err != nil {
		return err
	}

	if resp.Msg.GetShop().GetStatus() == sellingv1.ShopStatus_SHOP_STATUS_CLOSED {
		return errShopClosedForLink
	}

	return nil
}
