package main

import (
	"context"

	"connectrpc.com/connect"

	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

// stockProductOwners answers stock_service's RestockCreate — who owns each product (restock_flow.md, *Request data
// produk terlampir*) — from product_service in-process, through the same ProductByIds read inventory's reader makes.
type stockProductOwners struct {
	reader *inventoryProductReader
}

func NewStockProductOwners(products *product_v1.Service) stock_v1.ProductOwners {
	return &stockProductOwners{reader: &inventoryProductReader{products: products}}
}

func (o *stockProductOwners) Owners(ctx context.Context, callerTeamID uint64, productIDs []uint64) (map[uint64]uint64, error) {
	facts, err := o.reader.Facts(ctx, callerTeamID, productIDs)
	if err != nil {
		return nil, err
	}

	owners := make(map[uint64]uint64, len(facts))
	for id, f := range facts {
		owners[id] = f.TeamID
	}

	return owners, nil
}

// NewStockTeamTypes answers whether a restock's destination is a warehouse, with the same TeamByIds read the order
// metrics make (selling_team_types.go).
func NewStockTeamTypes(teams teamv1connect.TeamServiceClient) stock_v1.TeamTypeReader {
	return &sellingTeamTypes{teams: teams}
}

// stockPayingAccounts answers whether a restock's payment_id is one of the team's active operational accounts
// (dibayar-dari-rekening-operasional-tim) — the same FinancialAccountByIds read expense and inventory's restock make.
type stockPayingAccounts struct {
	accounts *financial_account_v1.Service
}

func NewStockPayingAccounts(accounts *financial_account_v1.Service) stock_v1.PayingAccounts {
	return &stockPayingAccounts{accounts: accounts}
}

func (a *stockPayingAccounts) Account(ctx context.Context, teamID, accountID uint64) (stock_v1.PayingAccount, bool, error) {
	row, err := teamAccount(ctx, a.accounts, teamID, accountID)
	if err != nil || row == nil {
		return stock_v1.PayingAccount{}, false, err
	}

	return stock_v1.PayingAccount{
		Name:        row.GetName(),
		Active:      row.GetStatus() == financial_accountv1.FinancialAccountStatus_FINANCIAL_ACCOUNT_STATUS_ACTIVE,
		Operational: row.GetOperational(),
	}, true, nil
}

// stockSupplierStores answers which supplier owns each store a restock line names — the same SupplierChannelByIds read
// inventory's checker makes. A deleted store is left out, so it reads as unknown and the line is refused.
type stockSupplierStores struct {
	channels supplierv1connect.SupplierChannelServiceClient
}

func NewStockSupplierStores(clients SupplierClients) stock_v1.SupplierStores {
	return &stockSupplierStores{channels: clients.Channels}
}

func (c *stockSupplierStores) Suppliers(ctx context.Context, teamID uint64, storeIDs []uint64) (map[uint64]uint64, error) {
	resp, err := c.channels.SupplierChannelByIds(ctx, connect.NewRequest(&supplierv1.SupplierChannelByIdsRequest{
		TeamId: teamID,
		Ids:    storeIDs,
	}))
	if err != nil {
		return nil, err
	}

	out := make(map[uint64]uint64, len(resp.Msg.GetChannels()))
	for id, store := range resp.Msg.GetChannels() {
		if !store.GetDeleted() {
			out[id] = store.GetSupplierId()
		}
	}

	return out, nil
}

// SearchAmong answers RestockProductSearch: stock_service hands over the products on its restocks, product_service names
// and searches them — the same plain method inventory's warehouse search uses, so the id list never comes from a browser.
func (o *stockProductOwners) SearchAmong(
	ctx context.Context,
	productIDs []uint64,
	q string,
	offset, limit int,
) ([]stock_v1.ProductMatch, int64, error) {
	rows, total, err := o.reader.products.SearchAmong(ctx, product_v1.ProductSearchAmong{
		IDs:    productIDs,
		Q:      q,
		Offset: offset,
		Limit:  limit,
	})
	if err != nil {
		return nil, 0, err
	}

	out := make([]stock_v1.ProductMatch, 0, len(rows))
	for _, row := range rows {
		out = append(out, stock_v1.ProductMatch{
			ID:          row.GetId(),
			TeamID:      row.GetTeamId(),
			ProductCode: row.GetProductCode(),
			Name:        row.GetName(),
			Archived:    row.GetArchived(),
		})
	}

	return out, total, nil
}
