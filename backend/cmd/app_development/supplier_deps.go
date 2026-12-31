package main

import (
	"context"
	"errors"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

// The supplier's two outside questions, and the one other services ask it
// (the-supplier-gets-its-own-service, docs/services/supplier_service/rpc.md).
//
//   - supplier_service asks team_service whether a team is a SELLING team, before SupplierCreate writes.
//   - inventory_service asks supplier_service whether a restock's supplier and store are live, archived or missing,
//     before a restock names them.
//
// Both over Connect under the CALLER's token — a client, not the handler in-process, so the services stay
// independent and the Wire graph has no cycle.

// SupplierClients is how other services ask the supplier — its suppliers and its stores, both under the caller's
// own token. One value, because the one asker (inventory) needs both, and one provider keeps the Wire graph as it was.
type SupplierClients struct {
	Suppliers supplierv1connect.SupplierServiceClient
	Channels  supplierv1connect.SupplierChannelServiceClient
}

// NewSupplierClient builds both supplier_service clients over the internal HTTP client.
func NewSupplierClient(cfg *Config, client *internalHTTPClient) SupplierClients {
	opts := connect.WithInterceptors(san_auth.ForwardBearer())

	return SupplierClients{
		Suppliers: supplierv1connect.NewSupplierServiceClient(client, cfg.InternalBaseURL, opts),
		Channels:  supplierv1connect.NewSupplierChannelServiceClient(client, cfg.InternalBaseURL, opts),
	}
}

// inventorySuppliers answers inventory's SupplierChecker with SupplierByIds and SupplierChannelByIds — the reads that
// return a deleted or archived supplier or store, marked, so "deleted", "archived" and "unknown" are told apart here:
// deleted and unknown alike are missing, archived is its own answer (a-supplier-and-its-store-can-be-archived).
type inventorySuppliers struct {
	suppliers supplierv1connect.SupplierServiceClient
	channels  supplierv1connect.SupplierChannelServiceClient
}

func NewInventorySupplierChecker(clients SupplierClients) inventory_v1.SupplierChecker {
	return &inventorySuppliers{suppliers: clients.Suppliers, channels: clients.Channels}
}

func (c *inventorySuppliers) SupplierState(
	ctx context.Context,
	teamID, supplierID uint64,
) (inventory_v1.SupplierState, error) {
	resp, err := c.suppliers.SupplierByIds(ctx, connect.NewRequest(&supplierv1.SupplierByIdsRequest{
		TeamId: teamID,
		Filter: &supplierv1.SupplierByIdsFilter{Ids: []uint64{supplierID}},
	}))
	if err != nil {
		return inventory_v1.SupplierMissing, err
	}

	for _, item := range resp.Msg.GetItems()[supplierID].GetItems() {
		if supplier := item.GetSupplier().GetMapData()[supplierID]; supplier != nil {
			return supplierState(supplier), nil
		}
	}

	return inventory_v1.SupplierMissing, nil
}

// supplierState reads one supplier's two flags: a deleted one is missing, archived or not — an archived one can still be
// deleted (a-supplier-and-its-store-can-be-archived, *delete*).
func supplierState(supplier *supplierv1.Supplier) inventory_v1.SupplierState {
	if supplier.GetDeleted() {
		return inventory_v1.SupplierMissing
	}

	if supplier.GetArchived() {
		return inventory_v1.SupplierArchived
	}

	return inventory_v1.SupplierLive
}

// Stores answers inventory's question about the stores restock lines name with SupplierChannelByIds — deleted and
// archived stores included, marked, so "deleted", "archived" and "unknown" are told apart here.
func (c *inventorySuppliers) Stores(
	ctx context.Context,
	teamID uint64,
	storeIDs []uint64,
) (map[uint64]inventory_v1.SupplierStore, error) {
	resp, err := c.channels.SupplierChannelByIds(ctx, connect.NewRequest(&supplierv1.SupplierChannelByIdsRequest{
		TeamId: teamID,
		Ids:    storeIDs,
	}))
	if err != nil {
		return nil, err
	}

	out := make(map[uint64]inventory_v1.SupplierStore, len(resp.Msg.GetChannels()))
	for id, store := range resp.Msg.GetChannels() {
		out[id] = inventory_v1.SupplierStore{
			SupplierID: store.GetSupplierId(),
			Live:       !store.GetDeleted(),
			Archived:   store.GetArchived(),
		}
	}

	return out, nil
}

// supplierSellingTeams answers supplier's SellingTeams with TeamByIds. NewTeamClient forwards no token —
// user_service's resolver sets it by hand, and so does this — so the bearer is copied off the context.
type supplierSellingTeams struct {
	teams teamv1connect.TeamServiceClient
}

func NewSupplierSellingTeams(teams teamv1connect.TeamServiceClient) supplier_v1.SellingTeams {
	return &supplierSellingTeams{teams: teams}
}

func (c *supplierSellingTeams) IsSelling(ctx context.Context, teamID uint64) (bool, error) {
	bearer := san_auth.GetBearer(ctx)
	if bearer == "" {
		return false, errors.New("no caller token to ask team_service with")
	}

	req := connect.NewRequest(&teamv1.TeamByIdsRequest{
		Filter:      &teamv1.TeamByIdsFilter{Ids: []uint64{teamID}},
		DataRequest: []teamv1.TeamByIdsDataType{teamv1.TeamByIdsDataType_TEAM_BY_IDS_DATA_TYPE_TEAM},
	})
	req.Header().Set("Authorization", "Bearer "+bearer)

	resp, err := c.teams.TeamByIds(ctx, req)
	if err != nil {
		return false, err
	}

	for _, item := range resp.Msg.GetItems()[teamID].GetItems() {
		if team := item.GetTeam().GetMapData()[teamID]; team != nil {
			return team.GetType() == teamv1.TeamType_TEAM_TYPE_SELLING, nil
		}
	}

	// An unknown team is not a selling team.
	return false, nil
}
