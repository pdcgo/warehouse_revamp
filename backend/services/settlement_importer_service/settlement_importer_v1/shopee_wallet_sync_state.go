package settlement_importer_v1

import (
	"context"
	"errors"
	"time"

	"connectrpc.com/connect"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
)

// ShopeeWalletSyncState answers what the extension's panel draws for the rows on screen — synced already, before the
// shop's file line, type not mapped, skipped, or syncable — and the shop's file line itself
// (the-extension-syncs-shopee-wallet-transactions, its *what the panel reads*: one read for the rows on screen).
//
// A READ (NO_SIDE_EFFECTS): the shop check, the file line, and ONE lookup of the rows' keys among the shop's synced
// lines — the importer's own tables, since settlement has no lookup by unique id. Same checks as the sync, in the
// same order; whose order a row belongs to is the sync's to say (it is not on screen).
func (s *Service) ShopeeWalletSyncState(
	ctx context.Context,
	req *connect.Request[settlement_importerv1.ShopeeWalletSyncStateRequest],
) (*connect.Response[settlement_importerv1.ShopeeWalletSyncStateResponse], error) {
	msg := req.Msg

	shop, refusal, code := s.checkShopCode(ctx, msg.GetTeamId(), msg.GetShopId(), marketplacev1.Marketplace_MARKETPLACE_SHOPEE, uploaderFrom(ctx))
	if refusal != "" {
		return nil, connect.NewError(code, errors.New(refusal))
	}

	fileLine, err := s.fileLineAt(ctx, shopeeDateLine, msg.GetTeamId(), shop.ID)
	if err != nil {
		return nil, dbError(err)
	}

	keys := make([]string, 0, len(msg.GetRows()))
	for _, row := range msg.GetRows() {
		keys = append(keys, walletKeyPrefix+row.GetTransactionId())
	}

	synced, err := s.syncedKeys(ctx, walletSheet, msg.GetTeamId(), shop.ID, keys)
	if err != nil {
		return nil, dbError(err)
	}

	out := &settlement_importerv1.ShopeeWalletSyncStateResponse{FileLineAt: unixOf(fileLine)}

	for _, row := range msg.GetRows() {
		out.Items = append(out.Items, &settlement_importerv1.ShopeeWalletSyncStateItem{
			TransactionId: row.GetTransactionId(),
			State:         walletState(row, fileLine, synced),
		})
	}

	return connect.NewResponse(out), nil
}

// walletState is one row's answer: SYNCED first, then the sync's own decisions in its order.
func walletState(
	row *settlement_importerv1.ShopeeWalletSyncStateRow,
	fileLine time.Time,
	synced map[string]bool,
) settlement_importerv1.ShopeeWalletSyncState {
	tx := walletTransaction{
		id:        row.GetTransactionId(),
		txType:    row.GetTransactionType(),
		status:    row.GetStatus(),
		flow:      row.GetFlow(),
		createdAt: time.Unix(row.GetCreatedAt(), 0).UTC(),
	}

	if synced[walletKeyPrefix+tx.id] {
		return settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SYNCED
	}

	rec := walletRecord(tx, fileLine)
	classifyWallet(&rec, tx)

	switch {
	case rec.reason == reasonBeforeFileLine:
		return settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_BEFORE_FILE_LINE
	case rec.reason == reasonUnmappedType:
		return settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_NOT_MAPPED
	case rec.outcome == outcomeSkipped:
		return settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SKIPPED
	default:
		return settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SYNCABLE
	}
}

// syncedKeys is which of the keys a sync of this shop posted, or found already there, on the synced sheet — Shopee's
// *Saldo Saya*, TikTok's *Transaksi*. Index-backed: one partial index per synced sheet — (unique_id) over that sheet's
// lines only, uploaded_file_lines_wallet_key_idx (00006) and uploaded_file_lines_tiktok_statement_key_idx (00008). The
// sheet is repeated as a LITERAL (`sheet = 'Saldo Saya'`) from this package's own constants, never a bound parameter: a
// generic plan cannot prove a partial index from `sheet = $1`.
func (s *Service) syncedKeys(ctx context.Context, sheet string, teamID, shopID uint64, keys []string) (map[string]bool, error) {
	var found []string

	err := s.db.
		WithContext(ctx).
		Raw(`SELECT DISTINCT l.unique_id
FROM uploaded_file_lines l
JOIN uploaded_files f ON f.id = l.uploaded_file_id
WHERE l.sheet = '`+sheet+`' AND l.unique_id IN ? AND l.outcome IN ('posted', 'existing')
  AND f.team_id = ? AND f.shop_id = ? AND f.kind = ?`, keys, teamID, shopID, kindExtension).
		Scan(&found).
		Error
	if err != nil {
		return nil, err
	}

	out := make(map[string]bool, len(found))
	for _, key := range found {
		out[key] = true
	}

	return out, nil
}
